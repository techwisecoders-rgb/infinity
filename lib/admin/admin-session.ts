import crypto from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "infinity_admin_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function getSecret(): string {
  const secret =
    process.env.ADMIN_DASHBOARD_PASSWORD ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error(
      "ADMIN_DASHBOARD_PASSWORD or SUPABASE_SERVICE_ROLE_KEY is not configured."
    );
  }
  return secret;
}

export function isAdminPasswordConfigured(): boolean {
  return Boolean(
    process.env.ADMIN_DASHBOARD_PASSWORD &&
      process.env.ADMIN_DASHBOARD_PASSWORD.trim().length > 0
  );
}

export function createAdminSessionToken(): string {
  const secret = getSecret();
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `admin:${expiresAt}`;
  const signature = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");
  return `${payload}.${signature}`;
}

export function verifyAdminSessionToken(token?: string | null): boolean {
  if (!token) return false;
  try {
    const secret = getSecret();
    const lastDot = token.lastIndexOf(".");
    if (lastDot === -1) return false;

    const payload = token.slice(0, lastDot);
    const signature = token.slice(lastDot + 1);
    const parts = payload.split(":");
    if (parts.length !== 2 || parts[0] !== "admin") return false;

    const expiresAt = Number(parts[1]);
    if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
      return false;
    }

    const expectedSig = crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("hex");

    const sigBuf = Buffer.from(signature, "utf8");
    const expBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

export function verifyAdminPassword(inputPassword: string): boolean {
  const expected = process.env.ADMIN_DASHBOARD_PASSWORD;
  if (!expected || !inputPassword) return false;
  const a = Buffer.from(inputPassword, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}
