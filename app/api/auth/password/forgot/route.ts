import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureStudentAccountTypeSchema } from "@/lib/supabase/ensure-student-account-type";
import { ensureGovernmentAccountTypeSchema } from "@/lib/supabase/ensure-government-account-type";
import { ensureAccountEmailUniquenessSchema } from "@/lib/supabase/ensure-account-email-uniqueness";
import { findProfileByEmailAndType, findProfilesByEmail, getAccountTypeLabel } from "@/lib/auth/account-lookup";
import { isSmtpConfigured, sendEmailOtp } from "@/lib/auth/otp-mailer";
import { background } from "@/lib/supabase/bounded";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").transform((value) => value.toLowerCase()),
  account_type: z.enum(["personal", "student", "creator", "business", "government"]).default("personal"),
});

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`password-forgot:${getClientIp(request)}`, 5, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const parsed = forgotPasswordSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Enter your email address." } },
        { status: 400 },
      );
    }

    const { email, account_type } = parsed.data;
    background(async () => {
      if (account_type === "student") await ensureStudentAccountTypeSchema();
      if (account_type === "government") await ensureGovernmentAccountTypeSchema();
      await ensureAccountEmailUniquenessSchema();
    });

    const admin = createAdminClient();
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
              message: `This email is registered under ${labels}. Select ${labels} to reset your password, or create a ${requestedLabel} account.`,
            },
          },
          { status: 403 },
        );
      }

      return NextResponse.json(
        {
          success: false,
          error: {
            code: "ACCOUNT_NOT_FOUND",
            message: "No account was found for this email. Switch to Create account to register.",
          },
        },
        { status: 404 },
      );
    }

    if (isSmtpConfigured()) {
      let expiresInSeconds = 600;
      let otpSent = true;
      try {
        const res = await sendEmailOtp(email, "login");
        expiresInSeconds = res.expiresInSeconds;
      } catch (smtpErr) {
        otpSent = false;
        console.warn("Forgot password OTP email send failed:", smtpErr);
      }
      return NextResponse.json({
        success: true,
        requiresOtp: true,
        message: otpSent
          ? `A 6-digit verification code has been sent to ${email}. Enter it below to reset your password.`
          : "Enter the 6-digit verification code below to reset your password.",
        data: { email, account_type, expires_in: expiresInSeconds },
      });
    }

    const supabase = await createClient();
    const { data: primaryAuthId } = await admin.rpc("get_auth_user_id_by_email", { p_email: email });
    if (primaryAuthId) {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
      if (otpError) {
        console.warn("Forgot password OTP send warning:", otpError.message);
      }
    }

    return NextResponse.json({
      success: true,
      requiresOtp: true,
      message: `A 6-digit verification code has been sent to ${email}. Enter it below to reset your password.`,
      data: { email, account_type, expires_in: 600 },
    });
  } catch (error) {
    console.error("Forgot password endpoint error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "An unexpected error occurred. Please try again." } },
      { status: 500 },
    );
  }
}
