import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import { isSmtpConfigured, sendEmailOtp } from "@/lib/auth/otp-mailer";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const ALLOWED_EMAIL = "universalcompanyteam@gmail.com";

const sendSeedOtpSchema = z.object({
  display_name: z.string().trim().min(2, "Enter the company page name.").max(80),
  username: z
    .string()
    .trim()
    .refine(isValidUsernameBody, "UNIQUE IDL must be 3–30 characters using only letters, numbers, or underscores.")
    .transform(normalizeInfinityUsername),
  email: z.string().trim().email("Enter a valid email address.").transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(32).optional(),
  password: z.string().min(1, "Enter the access password."),
  confirm_password: z.string().min(1, "Confirm the access password."),
});

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`company-seeds-send:${getClientIp(request)}`, 5, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const parsed = sendSeedOtpSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Invalid details." } },
        { status: 400 },
      );
    }

    const { email, password, confirm_password, username } = parsed.data;

    if (email !== ALLOWED_EMAIL) {
      return NextResponse.json(
        { success: false, error: { code: "UNAUTHORIZED_EMAIL", message: `Only ${ALLOWED_EMAIL} is authorized for Company Seeds.` } },
        { status: 403 },
      );
    }

    const expectedPassword = process.env.COMPANY_SEEDS_PASSWORD || "768546";
    if (password !== expectedPassword) {
      return NextResponse.json(
        { success: false, error: { code: "INVALID_PASSWORD", message: "Incorrect access password." } },
        { status: 403 },
      );
    }

    if (password !== confirm_password) {
      return NextResponse.json(
        { success: false, error: { code: "PASSWORD_MISMATCH", message: "The passwords do not match." } },
        { status: 400 },
      );
    }

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json(
        { success: false, error: { code: "AUTH_SERVER_CONFIG", message: "Server configuration is incomplete." } },
        { status: 500 },
      );
    }

    const admin = createAdminClient();
    const rawBody = stripUsernamePrefix(username);
    const { data: existingUsername } = await admin
      .from("profiles")
      .select("id")
      .in("username", [username, rawBody])
      .maybeSingle();

    if (existingUsername) {
      return NextResponse.json(
        { success: false, error: { code: "USERNAME_TAKEN", message: "That UNIQUE IDL is already taken. Choose another one." } },
        { status: 409 },
      );
    }

    if (!isSmtpConfigured()) {
      return NextResponse.json(
        { success: false, error: { code: "SMTP_NOT_CONFIGURED", message: "Email OTP delivery (SMTP) is not configured on this server." } },
        { status: 503 },
      );
    }

    let expiresInSeconds = 600;
    try {
      const res = await sendEmailOtp(ALLOWED_EMAIL, "register");
      expiresInSeconds = res.expiresInSeconds;
    } catch (smtpErr) {
      console.error("[company-seeds/send-otp] SMTP send failed:", smtpErr);
      const msg = smtpErr instanceof Error ? smtpErr.message : "Could not send verification email.";
      return NextResponse.json(
        { success: false, error: { code: "OTP_SEND_FAILED", message: `Could not send the 6-digit OTP email (${msg}). Please try again.` } },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      message: `A 6-digit verification code has been sent to ${ALLOWED_EMAIL}.`,
      data: { email: ALLOWED_EMAIL, username, expires_in: expiresInSeconds },
    });
  } catch (err) {
    console.error("[company-seeds/send-otp] Error:", err);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Could not process request. Please try again." } },
      { status: 500 },
    );
  }
}
