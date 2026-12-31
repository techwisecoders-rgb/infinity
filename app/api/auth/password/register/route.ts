import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureStudentAccountTypeSchema } from "@/lib/supabase/ensure-student-account-type";
import { ensureGovernmentAccountTypeSchema } from "@/lib/supabase/ensure-government-account-type";
import { ensureAccountEmailUniquenessSchema } from "@/lib/supabase/ensure-account-email-uniqueness";
import { findProfileByEmailAndType, getAccountTypeLabel } from "@/lib/auth/account-lookup";
import { isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import { isSmtpConfigured, sendEmailOtp } from "@/lib/auth/otp-mailer";
import { background } from "@/lib/supabase/bounded";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const registerSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").transform((value) => value.toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters.").max(72, "Password must be 72 characters or fewer."),
  display_name: z.string().trim().min(2, "Enter your name.").max(80),
  username: z
    .string()
    .trim()
    .refine(isValidUsernameBody, "Username must be 3–30 characters and use only letters, numbers, or underscores.")
    .transform(normalizeInfinityUsername),
  account_type: z.enum(["personal", "student", "creator", "business", "government"]).default("personal"),
  phone: z.string().trim().max(32).optional(),
  government_designation: z.string().trim().max(120).optional(),
});

function apiError(message: string, status: number, code: string) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`password-register:${getClientIp(request)}`, 5, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const parsed = registerSchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(parsed.error.issues[0]?.message || "Check your registration details.", 400, "VALIDATION_ERROR");
    }

    const { email, display_name, username, account_type, government_designation } = parsed.data;
    // Schema self-healing runs in the background so a slow/unreachable DB
    // can never stall registration (migrations 063-068 already applied these).
    background(async () => {
      if (account_type === "student") await ensureStudentAccountTypeSchema();
      if (account_type === "government") await ensureGovernmentAccountTypeSchema();
      await ensureAccountEmailUniquenessSchema();
    });

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return apiError("Server setup is incomplete: the Supabase service role key is missing.", 500, "AUTH_SERVER_CONFIG");
    }

    const admin = createAdminClient();
    const rawUsernameBody = stripUsernamePrefix(username);

    // Check username availability before sending the registration OTP.
    const { data: usernameOwner, error: usernameCheckError } = await admin
      .from("profiles")
      .select("id")
      .in("username", [username, rawUsernameBody])
      .maybeSingle();

    if (usernameCheckError) {
      console.error("Registration username lookup failed:", usernameCheckError.message);
      return apiError("The account database is not ready. Apply the latest Supabase migrations and try again.", 503, "PROFILE_DATABASE_NOT_READY");
    }
    if (usernameOwner) {
      return apiError("That username is already taken. Choose another username.", 409, "USERNAME_TAKEN");
    }

    // One email = one account per account type, while allowing the same email across different account types.
    const existingForType = await findProfileByEmailAndType(admin, email, account_type);
    if (existingForType) {
      const { data: authUserRes } = await admin.auth.admin.getUserById(existingForType.id);
      const isConfirmed = Boolean(authUserRes?.user?.email_confirmed_at || existingForType.username);
      if (isConfirmed) {
        const label = getAccountTypeLabel(account_type);
        return apiError(
          `A ${label} account with this email already exists. Sign in instead or choose a different account type.`,
          409,
          "EMAIL_ALREADY_REGISTERED",
        );
      }
    }

    if (isSmtpConfigured()) {
      try {
        const { expiresInSeconds } = await sendEmailOtp(email, "register");
        return NextResponse.json({
          success: true,
          requiresOtp: true,
          message: `A 6-digit verification code has been sent to ${email}. Enter it below to complete registration.`,
          data: {
            email,
            username,
            account_type,
            expires_in: expiresInSeconds,
          },
        });
      } catch (smtpErr) {
        console.error("Registration OTP email send failed:", smtpErr);
        const msg = smtpErr instanceof Error ? smtpErr.message : "Could not send verification email.";
        return apiError(
          `Could not send the verification code email (${msg}). Please check SMTP settings and try again.`,
          502,
          "OTP_SEND_FAILED",
        );
      }
    }

    // If the real email already exists in auth.users for another account type, avoid mutating its metadata.
    const { data: existingPrimaryAuthId } = await admin.rpc("get_auth_user_id_by_email", { p_email: email });
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: existingPrimaryAuthId
        ? { shouldCreateUser: false }
        : {
            shouldCreateUser: true,
            data: {
              account_type,
              display_name,
              username,
              real_email: email,
              ...(government_designation ? { government_designation } : {}),
            },
          },
    });

    if (error) {
      console.error("Supabase registration OTP send failed:", error.message);
      const message = error.message.toLowerCase();
      if (message.includes("database error saving new user")) {
        return apiError(
          "Supabase could not create the account because its signup database trigger is not updated. Apply migration 029_auth_signup_trigger_fix.sql in the Supabase SQL Editor, then try again.",
          503,
          "AUTH_DATABASE_TRIGGER_ERROR",
        );
      }
      return apiError(
        error.message || "Could not send the verification code email. Please check Supabase email settings and try again.",
        502,
        "OTP_SEND_FAILED",
      );
    }

    return NextResponse.json({
      success: true,
      requiresOtp: true,
      message: `A 6-digit verification code has been sent to ${email}. Enter it below to complete registration.`,
      data: {
        email,
        username,
        account_type,
        expires_in: 600,
      },
    });
  } catch (error) {
    console.error("Password registration endpoint error:", error);
    return apiError(
      error instanceof Error ? error.message : "An unexpected error occurred while creating your account. Please try again.",
      500,
      "INTERNAL_ERROR",
    );
  }
}
