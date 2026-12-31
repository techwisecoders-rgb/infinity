import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import { isSmtpConfigured, sendEmailOtp } from "@/lib/auth/otp-mailer";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const ALLOWED_EMAIL = "universalcompanyteam@gmail.com";

const loginSendOtpSchema = z.object({
  username: z
    .string()
    .trim()
    .refine(isValidUsernameBody, "UNIQUE IDL must be 3–30 characters using only letters, numbers, or underscores.")
    .transform(normalizeInfinityUsername),
  email: z.string().trim().email("Enter a valid email address.").transform((v) => v.toLowerCase()),
  password: z.string().min(1, "Enter the access password."),
});

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`company-seeds-login-send:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const parsed = loginSendOtpSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Invalid details." } },
        { status: 400 },
      );
    }

    const { username, email, password } = parsed.data;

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

    const admin = createAdminClient();
    const rawBody = stripUsernamePrefix(username);
    const { data: profile, error: lookupError } = await admin
      .from("profiles")
      .select("id, username, display_name, account_type")
      .in("username", [username, rawBody])
      .maybeSingle();

    if (lookupError || !profile) {
      return NextResponse.json(
        { success: false, error: { code: "ACCOUNT_NOT_FOUND", message: "No company page found with that UNIQUE IDL." } },
        { status: 404 },
      );
    }

    if (profile.account_type !== "company") {
      return NextResponse.json(
        { success: false, error: { code: "NOT_COMPANY_SEED", message: "That UNIQUE IDL does not belong to a Company Seeds account." } },
        { status: 403 },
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
      const res = await sendEmailOtp(ALLOWED_EMAIL, "login");
      expiresInSeconds = res.expiresInSeconds;
    } catch (smtpErr) {
      console.error("[company-seeds/login-send-otp] SMTP send failed:", smtpErr);
      const msg = smtpErr instanceof Error ? smtpErr.message : "Could not send verification email.";
      return NextResponse.json(
        { success: false, error: { code: "OTP_SEND_FAILED", message: `Could not send the 6-digit OTP email (${msg}). Please try again.` } },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      message: `A 6-digit verification code has been sent to ${ALLOWED_EMAIL}.`,
      data: {
        email: ALLOWED_EMAIL,
        username: profile.username,
        display_name: profile.display_name,
        expires_in: expiresInSeconds,
      },
    });
  } catch (err) {
    console.error("[company-seeds/login-send-otp] Error:", err);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Could not process sign-in request." } },
      { status: 500 },
    );
  }
}
