import { NextResponse } from "next/server";
import { createClient as createStatelessClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureStudentAccountTypeSchema } from "@/lib/supabase/ensure-student-account-type";
import { ensureGovernmentAccountTypeSchema } from "@/lib/supabase/ensure-government-account-type";
import { ensureAccountEmailUniquenessSchema } from "@/lib/supabase/ensure-account-email-uniqueness";
import { findProfileByEmailAndType, findProfilesByEmail, getAccountTypeLabel } from "@/lib/auth/account-lookup";
import { saveUserPasswordHash, verifyUserPasswordHash } from "@/lib/auth/password";
import { isSmtpConfigured, sendEmailOtp } from "@/lib/auth/otp-mailer";
import { background } from "@/lib/supabase/bounded";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").transform((value) => value.toLowerCase()),
  password: z.string().min(1, "Enter your password."),
  account_type: z.enum(["personal", "student", "creator", "business", "government"]).default("personal"),
});

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`password-login:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Enter your email and password." } },
        { status: 400 },
      );
    }

    const { email, password, account_type } = parsed.data;
    // Schema self-healing runs in the background so a slow/unreachable DB
    // can never stall sign-in (migrations 063-068 already applied these).
    background(async () => {
      if (account_type === "student") await ensureStudentAccountTypeSchema();
      if (account_type === "government") await ensureGovernmentAccountTypeSchema();
      await ensureAccountEmailUniquenessSchema();
    });
    const admin = createAdminClient();

    // Resolve the specific account matching (email, account_type).
    const matchedProfile = await findProfileByEmailAndType(admin, email, account_type);
    if (!matchedProfile) {
      const otherProfiles = await findProfilesByEmail(admin, email);
      if (otherProfiles.length > 0) {
        const labels = Array.from(new Set(otherProfiles.map((p) => getAccountTypeLabel(p.account_type)))).join(", ");
        const requestedLabel = getAccountTypeLabel(account_type);
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "ACCOUNT_TYPE_MISMATCH",
              message: `This email is registered under ${labels}. Select ${labels} to sign in, or create a ${requestedLabel} account.`,
            },
          },
          { status: 403 },
        );
      }

      return NextResponse.json(
        { success: false, error: { code: "INVALID_CREDENTIALS", message: "The email or password is incorrect. Check your details and try again." } },
        { status: 401 },
      );
    }

    const userId = matchedProfile.id;
    {
      // Check if user_credentials has a bcrypt hash for this user.
      const { data: credential, error: credentialError } = await admin
        .from("user_credentials")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();

      if (credentialError) {
        console.error("Credential lookup error:", credentialError.message);
        return NextResponse.json(
          { success: false, error: { code: "CREDENTIAL_LOOKUP_FAILED", message: "Could not verify your credentials. Please try again." } },
          { status: 503 },
        );
      }

      if (credential?.user_id) {
        const { valid: passwordValid, error: verifyError } = await verifyUserPasswordHash(admin, userId, password);
        if (verifyError) {
          return NextResponse.json(
            { success: false, error: { code: "CREDENTIAL_VERIFY_FAILED", message: "Could not verify your password. Please try again." } },
            { status: 503 },
          );
        }
        if (!passwordValid) {
          return NextResponse.json(
            { success: false, error: { code: "INVALID_CREDENTIALS", message: "The email or password is incorrect. Check your details and try again." } },
            { status: 401 },
          );
        }
      } else {
        const { data: authUserRes } = await admin.auth.admin.getUserById(userId);
        const authEmail = authUserRes?.user?.email || email;
        const statelessSupabase = createStatelessClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          { auth: { persistSession: false, autoRefreshToken: false } },
        );
        const { data: authCheck, error: authCheckError } = await statelessSupabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });
        if (authCheckError || !authCheck.user) {
          const rawMessage = authCheckError?.message?.toLowerCase() || "";
          const message = rawMessage.includes("email not confirmed")
            ? "Please verify your email address with the 6-digit code before signing in."
            : "The email or password is incorrect. Check your details and try again.";
          return NextResponse.json({ success: false, error: { code: "INVALID_CREDENTIALS", message } }, { status: 401 });
        }

        await saveUserPasswordHash(admin, userId, password);
      }
    }

    if (isSmtpConfigured()) {
      try {
        const { expiresInSeconds } = await sendEmailOtp(email, "login");
        return NextResponse.json({
          success: true,
          requiresOtp: true,
          message: `A 6-digit verification code has been sent to ${email}. Enter it below to sign in.`,
          data: { email, account_type, expires_in: expiresInSeconds },
        });
      } catch (smtpErr) {
        console.error("Login OTP email send failed:", smtpErr);
        const msg = smtpErr instanceof Error ? smtpErr.message : "Could not send verification email.";
        return NextResponse.json(
          {
            success: false,
            error: {
              code: "OTP_SEND_FAILED",
              message: `Could not send the verification code email (${msg}). Please check SMTP settings and try again.`,
            },
          },
          { status: 502 },
        );
      }
    }

    const supabase = await createClient();
    const { data: primaryAuthId } = await admin.rpc("get_auth_user_id_by_email", { p_email: email });
    if (!primaryAuthId) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "OTP_SEND_FAILED",
            message: "Could not send the verification code email. Configure SMTP_HOST, SMTP_USER, and SMTP_PASS on the server and try again.",
          },
        },
        { status: 502 },
      );
    }

    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    if (otpError) {
      console.error("Login OTP send error:", otpError.message);
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "OTP_SEND_FAILED",
            message: otpError.message || "Could not send the verification code email. Please check email settings and try again.",
          },
        },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      requiresOtp: true,
      message: `A 6-digit verification code has been sent to ${email}. Enter it below to sign in.`,
      data: { email, account_type, expires_in: 600 },
    });
  } catch (error) {
    console.error("Password login endpoint error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "An unexpected error occurred while signing in. Please try again." } },
      { status: 500 },
    );
  }
}
