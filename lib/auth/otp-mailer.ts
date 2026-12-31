import crypto from "node:crypto";
import net from "node:net";
import tls from "node:tls";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureOtpCodesSchema } from "@/lib/supabase/ensure-otp-schema";
import { withTimeout } from "@/lib/supabase/bounded";

const SMTP_TIMEOUT_MS = 15000;

function cleanEnv(value: string | undefined): string {
  const trimmed = (value || "").trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractEmailAddress(value: string): string | null {
  const angleMatch = value.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (angleMatch?.[1]) return angleMatch[1].trim();
  const bareMatch = value.match(/([^\s<>"]+@[^\s<>"]+)/);
  if (bareMatch?.[1]) return bareMatch[1].trim();
  return null;
}

function normalizeSmtpBody(content: string): string {
  // RFC 5321 requires CRLF line endings and dot-stuffing for lines starting with ".".
  return content.replace(/\r?\n/g, "\r\n").replace(/^\./gm, "..");
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    cleanEnv(process.env.SMTP_HOST) &&
    cleanEnv(process.env.SMTP_USER) &&
    cleanEnv(process.env.SMTP_PASS)
  );
}

function hashOtpCode(email: string, otp: string): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY is required to hash OTP codes");
  return crypto
    .createHmac("sha256", secret)
    .update(`${email.trim().toLowerCase()}:${otp}`)
    .digest("hex");
}

function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function createLineReader(socket: net.Socket | tls.TLSSocket) {
  let buffer = "";
  let closed = false;
  const waiters: Array<{ resolve: (line: string) => void; reject: (err: Error) => void }> = [];
  const lines: string[] = [];

  function rejectAll(err: Error) {
    closed = true;
    while (waiters.length > 0) {
      const w = waiters.shift();
      w?.reject(err);
    }
  }

  function onData(chunk: Buffer) {
    buffer += chunk.toString("utf8");
    let idx = buffer.indexOf("\n");
    while (idx !== -1) {
      const line = buffer.slice(0, idx).replace(/\r$/, "");
      buffer = buffer.slice(idx + 1);
      const waiter = waiters.shift();
      if (waiter) waiter.resolve(line);
      else lines.push(line);
      idx = buffer.indexOf("\n");
    }
  }

  function onClose() {
    rejectAll(new Error("SMTP connection closed unexpectedly"));
  }

  function onTimeout() {
    rejectAll(new Error("SMTP response timed out"));
  }

  function onError(err: Error) {
    rejectAll(err);
  }

  socket.on("data", onData);
  socket.once("close", onClose);
  socket.once("end", onClose);
  socket.once("timeout", onTimeout);
  socket.once("error", onError);

  async function readResponse(expectedPrefix: string): Promise<string> {
    const collected: string[] = [];
    while (true) {
      let line: string;
      if (lines.length > 0) {
        line = lines.shift()!;
      } else if (closed) {
        throw new Error("SMTP connection closed before response completed");
      } else {
        line = await new Promise<string>((resolve, reject) => {
          waiters.push({ resolve, reject });
        });
      }
      collected.push(line);
      // Final reply line is "250 text" or a bare "250" with no trailing space.
      if (/^\d{3}(?: |$)/.test(line)) {
        const code = line.slice(0, 3);
        if (!code.startsWith(expectedPrefix)) {
          throw new Error(`SMTP error (${code}): ${collected.join(" | ")}`);
        }
        return collected.join("\n");
      }
    }
  }

  function detach() {
    socket.removeListener("data", onData);
    socket.removeListener("close", onClose);
    socket.removeListener("end", onClose);
    socket.removeListener("timeout", onTimeout);
    socket.removeListener("error", onError);
  }

  return { readResponse, detach };
}

function parseEhloAuthMethods(ehloResponse: string): Set<string> {
  const methods = new Set<string>();
  for (const line of ehloResponse.split(/\r?\n/)) {
    const match = line.match(/^\d{3}[ -]AUTH(?:=| )(.+)$/i);
    if (!match?.[1]) continue;
    for (const token of match[1].trim().split(/\s+/)) {
      if (token) methods.add(token.toUpperCase());
    }
  }
  return methods;
}

export async function sendSmtpMail(params: {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  envelopeFrom?: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const { host, port, user, pass, from, to, subject, text, html } = params;
  const envelopeFrom = (params.envelopeFrom || extractEmailAddress(from) || user).trim();
  const rejectUnauthorized = cleanEnv(process.env.SMTP_TLS_REJECT_UNAUTHORIZED).toLowerCase() !== "false";

  let socket: net.Socket | tls.TLSSocket = port === 465
    ? tls.connect({ host, port, servername: host, rejectUnauthorized })
    : net.connect({ host, port });

  socket.setTimeout(SMTP_TIMEOUT_MS);
  let reader: ReturnType<typeof createLineReader> | null = null;

  // Hard deadline for the whole SMTP transaction. The socket timeout above is
  // only an inactivity timeout, so a trickling or unresponsive server could
  // otherwise keep the OTP request pending indefinitely.
  const deadline = setTimeout(() => {
    try {
      socket.destroy(new Error("SMTP send timed out"));
    } catch {}
  }, SMTP_TIMEOUT_MS);

  try {
    await new Promise<void>((resolve, reject) => {
      const onReady = () => {
        socket.removeListener("error", onError);
        socket.removeListener("timeout", onTimeout);
        resolve();
      };
      const onError = (err: Error) => {
        socket.removeListener("connect", onReady);
        socket.removeListener("secureConnect", onReady);
        socket.removeListener("timeout", onTimeout);
        reject(err);
      };
      const onTimeout = () => {
        socket.removeListener("connect", onReady);
        socket.removeListener("secureConnect", onReady);
        socket.removeListener("error", onError);
        reject(new Error("SMTP connection timed out"));
      };

      if (port === 465) {
        // Implicit TLS: "secureConnect" is the reliable ready event.
        (socket as tls.TLSSocket).once("secureConnect", onReady);
      } else {
        socket.once("connect", onReady);
      }
      socket.once("error", onError);
      socket.once("timeout", onTimeout);
    });

    reader = createLineReader(socket);
    await reader.readResponse("2");

    const sendCmd = async (cmd: string, expectedPrefix: string) => {
      socket.write(`${cmd}\r\n`);
      return reader!.readResponse(expectedPrefix);
    };

    const ehloDomain = (envelopeFrom.includes("@") ? envelopeFrom.split("@")[1] : "") || "companyinfinity.com";
    let ehloResponse = await sendCmd(`EHLO ${ehloDomain}`, "2");

    if (port !== 465 && (port === 587 || /\bSTARTTLS\b/i.test(ehloResponse))) {
      await sendCmd("STARTTLS", "2");
      reader.detach();
      socket = tls.connect({ socket, servername: host, rejectUnauthorized });
      socket.setTimeout(SMTP_TIMEOUT_MS);
      await new Promise<void>((resolve, reject) => {
        const onReady = () => {
          socket.removeListener("error", onError);
          socket.removeListener("timeout", onTimeout);
          resolve();
        };
        const onError = (err: Error) => {
          socket.removeListener("secureConnect", onReady);
          socket.removeListener("timeout", onTimeout);
          reject(err);
        };
        const onTimeout = () => {
          socket.removeListener("secureConnect", onReady);
          socket.removeListener("error", onError);
          reject(new Error("SMTP TLS handshake timed out"));
        };
        socket.once("secureConnect", onReady);
        socket.once("error", onError);
        socket.once("timeout", onTimeout);
      });
      reader = createLineReader(socket);
      ehloResponse = await sendCmd(`EHLO ${ehloDomain}`, "2");
    }

    const authMethods = parseEhloAuthMethods(ehloResponse);
    if (authMethods.size > 0 && !authMethods.has("LOGIN") && authMethods.has("PLAIN")) {
      const plainToken = Buffer.from(`\0${user}\0${pass}`, "utf8").toString("base64");
      await sendCmd(`AUTH PLAIN ${plainToken}`, "2");
    } else {
      await sendCmd("AUTH LOGIN", "3");
      await sendCmd(Buffer.from(user, "utf8").toString("base64"), "3");
      await sendCmd(Buffer.from(pass, "utf8").toString("base64"), "2");
    }

    await sendCmd(`MAIL FROM:<${envelopeFrom}>`, "2");
    await sendCmd(`RCPT TO:<${to}>`, "2");
    await sendCmd("DATA", "3");

    const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
    const messageIdDomain = (envelopeFrom.includes("@") ? envelopeFrom.split("@")[1] : "") || "companyinfinity.com";
    const messageId = `<${crypto.randomUUID()}@${messageIdDomain}>`;
    const boundary = `----=_InfinityOtp_${crypto.randomBytes(12).toString("hex")}`;
    const safeText = normalizeSmtpBody(text);
    const safeHtml = normalizeSmtpBody(html);
    const message = [
      `From: ${from}`,
      `To: <${to}>`,
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${messageId}`,
      "MIME-Version: 1.0",
      "Auto-Submitted: auto-generated",
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      safeText,
      "",
      `--${boundary}`,
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      safeHtml,
      "",
      `--${boundary}--`,
      ".",
    ].join("\r\n");

    await sendCmd(message, "2");
    try {
      await sendCmd("QUIT", "2");
    } catch {}
    try {
      socket.end();
    } catch {}
  } finally {
    clearTimeout(deadline);
    try {
      reader?.detach();
      socket.destroy();
    } catch {}
  }
}

export async function sendEmailOtp(email: string, purpose: "register" | "login"): Promise<{ expiresInSeconds: number }> {
  // Self-healing DDL only — never let a slow DB stall the OTP request.
  await withTimeout(ensureOtpCodesSchema(), 3000, false);
  const normalizedEmail = email.trim().toLowerCase();
  const expiryMinutes = Math.max(1, Number(cleanEnv(process.env.OTP_EXPIRY_MINUTES)) || 10);
  const expiresInSeconds = expiryMinutes * 60;
  const otp = generateSixDigitOtp();
  const codeHash = hashOtpCode(normalizedEmail, otp);
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();

  const admin = createAdminClient();

  // Invalidate any previous unconsumed OTPs for this email & purpose.
  await admin
    .from("otp_codes")
    .update({ consumed_at: new Date().toISOString() })
    .eq("email", normalizedEmail)
    .eq("purpose", purpose)
    .is("consumed_at", null);

  const { error: insertError } = await admin.from("otp_codes").insert({
    email: normalizedEmail,
    code_hash: codeHash,
    purpose,
    expires_at: expiresAt,
  });

  if (insertError) {
    throw new Error(`Could not store verification code: ${insertError.message}`);
  }

  const host = cleanEnv(process.env.SMTP_HOST);
  const port = Number(cleanEnv(process.env.SMTP_PORT)) || 587;
  const user = cleanEnv(process.env.SMTP_USER);
  const rawPass = cleanEnv(process.env.SMTP_PASS);
  // Google displays Gmail App Passwords in groups of 4 separated by spaces.
  const pass = host.toLowerCase().includes("gmail.com") ? rawPass.replace(/\s+/g, "") : rawPass;
  const configuredFrom = cleanEnv(process.env.SMTP_FROM) || "INFINITY";
  const fromEmail = extractEmailAddress(configuredFrom);
  const envelopeFrom = (user.includes("@") ? user : fromEmail) || user;
  const fromAddress = configuredFrom.includes("<") && configuredFrom.includes(">")
    ? configuredFrom
    : fromEmail
      ? `INFINITY <${fromEmail}>`
      : `${configuredFrom} <${envelopeFrom}>`;
  const actionText = purpose === "register" ? "complete your Infinity registration" : "sign in to your Infinity account";

  const plainText = [
    "INFINITY VERIFICATION",
    "",
    `Your 6-digit verification code is: ${otp}`,
    "",
    `Enter this code to ${actionText}. This code expires in ${expiryMinutes} minutes.`,
    "",
    "Never share this code with anyone. If you did not request it, you can safely ignore this email.",
  ].join("\n");

  await sendSmtpMail({
    host,
    port,
    user,
    pass,
    from: fromAddress,
    envelopeFrom,
    to: normalizedEmail,
    subject: `${otp} is your Infinity 6-digit verification code`,
    text: plainText,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #07101f; color: #f8fafc; border-radius: 12px; border: 1px solid rgba(57,232,244,0.25);">
        <div style="font-size: 13px; letter-spacing: 0.14em; color: #39e8f4; font-weight: 700; margin-bottom: 12px;">&#9854;&#65039; INFINITY VERIFICATION</div>
        <h2 style="margin: 0 0 12px; font-size: 20px; color: #ffffff;">Your 6-digit verification code</h2>
        <p style="margin: 0 0 20px; font-size: 14px; color: #cbd5e1; line-height: 1.5;">
          Enter the code below to ${actionText}. This code expires in ${expiryMinutes} minutes.
        </p>
        <div style="font-size: 32px; font-weight: 800; letter-spacing: 0.28em; text-align: center; padding: 16px; background: rgba(57,232,244,0.1); border: 1px solid rgba(57,232,244,0.35); border-radius: 10px; color: #39e8f4; margin-bottom: 20px;">
          ${otp}
        </div>
        <p style="margin: 0; font-size: 12px; color: #94a3b8;">
          Never share this code with anyone. If you did not request it, you can safely ignore this email.
        </p>
      </div>
    `,
  });

  return { expiresInSeconds };
}

export async function verifyEmailOtp(
  email: string,
  otp: string,
  purpose: "register" | "login",
): Promise<{ valid: boolean; message?: string }> {
  await withTimeout(ensureOtpCodesSchema(), 3000, false);
  const normalizedEmail = email.trim().toLowerCase();
  const admin = createAdminClient();

  const { data: record, error } = await admin
    .from("otp_codes")
    .select("*")
    .eq("email", normalizedEmail)
    .eq("purpose", purpose)
    .is("consumed_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !record) {
    return { valid: false, message: "No active 6-digit verification code was found. Please request a new code." };
  }

  if (new Date(record.expires_at).getTime() < Date.now()) {
    await admin.from("otp_codes").update({ consumed_at: new Date().toISOString() }).eq("id", record.id);
    return { valid: false, message: "Your 6-digit verification code has expired. Please request a new code." };
  }

  if (record.attempts >= 5) {
    await admin.from("otp_codes").update({ consumed_at: new Date().toISOString() }).eq("id", record.id);
    return { valid: false, message: "Too many incorrect attempts. Please request a new 6-digit code." };
  }

  const expectedHash = hashOtpCode(normalizedEmail, otp);
  const expectedBuf = Buffer.from(expectedHash, "hex");
  const storedBuf = Buffer.from(record.code_hash, "hex");
  const valid =
    expectedBuf.length === storedBuf.length &&
    crypto.timingSafeEqual(expectedBuf, storedBuf);

  if (!valid) {
    // Atomically consume an attempt so parallel guesses cannot race past the cap.
    const { data: updated } = await admin
      .from("otp_codes")
      .update({ attempts: (record.attempts ?? 0) + 1 })
      .eq("id", record.id)
      .eq("attempts", record.attempts)
      .is("consumed_at", null)
      .select("id, attempts")
      .maybeSingle();
    if (!updated) {
      return { valid: false, message: "Too many incorrect attempts. Please request a new 6-digit code." };
    }
    return { valid: false, message: "Invalid 6-digit verification code. Please check and try again." };
  }

  await admin.from("otp_codes").update({ consumed_at: new Date().toISOString() }).eq("id", record.id);
  return { valid: true };
}
