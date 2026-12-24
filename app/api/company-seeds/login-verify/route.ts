import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import { verifyEmailOtp } from "@/lib/auth/otp-mailer";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const ALLOWED_EMAIL = "universalcompanyteam@gmail.com";

const loginVerifySchema = z.object({
  username: z
    .string()
    .trim()
    .refine(isValidUsernameBody, "UNIQUE IDL must be 3–30 characters using only letters, numbers, or underscores.")
    .transform(normalizeInfinityUsername),
  email: z.string().trim().email("Enter a valid email address.").transform((v) => v.toLowerCase()),
  password: z.string().min(1, "Enter the access password."),
  otp: z.string().regex(/^\d{6}$/, "OTP must be 6 digits."),
});

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`company-seeds-login-verify:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const parsed = loginVerifySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Invalid verification details." } },
        { status: 400 },
      );
    }

    const { username, email, password, otp } = parsed.data;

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

    const otpCheck = await verifyEmailOtp(ALLOWED_EMAIL, otp, "login");
    if (!otpCheck.valid) {
      return NextResponse.json(
        { success: false, error: { code: "INVALID_OTP", message: otpCheck.message || "Invalid or expired 6-digit verification code. Please try again." } },
        { status: 401 },
      );
    }

    const admin = createAdminClient();
    const rawBody = stripUsernamePrefix(username);
    const { data: profile, error: lookupError } = await admin
      .from("profiles")
      .select("*")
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

    const { data: authUserRes, error: authLookupError } = await admin.auth.admin.getUserById(profile.id);
    const targetAuthEmail = authUserRes?.user?.email;
    if (authLookupError || !targetAuthEmail) {
      return NextResponse.json(
        { success: false, error: { code: "AUTH_USER_NOT_FOUND", message: "Could not locate auth record for this company page." } },
        { status: 500 },
      );
    }

    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: targetAuthEmail,
    });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      return NextResponse.json(
        { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not start session." } },
        { status: 500 },
      );
    }

    const supabase = await createClient();
    const { data: sessionData, error: sessionError } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "magiclink",
    });

    if (sessionError || !sessionData.user) {
      return NextResponse.json(
        { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not sign in after OTP verification." } },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      message: "Signed in successfully.",
      data: {
        profile,
        session: sessionData.session
          ? {
              expires_at: sessionData.session.expires_at,
              expires_in: sessionData.session.expires_in,
              token_type: sessionData.session.token_type,
              user: sessionData.session.user,
            }
          : null,
      },
    });
  } catch (err) {
    console.error("[company-seeds/login-verify] Error:", err);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Could not verify OTP. Please try again." } },
      { status: 500 },
    );
  }
}
