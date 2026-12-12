import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureStudentAccountTypeSchema } from "@/lib/supabase/ensure-student-account-type";
import { ensureStudentSchema } from "@/lib/supabase/ensure-student-schema";
import { ensureWorkerSchema } from "@/lib/supabase/ensure-worker-schema";
import { ensureAccountEmailUniquenessSchema } from "@/lib/supabase/ensure-account-email-uniqueness";
import { findProfileByEmailAndType, getAccountTypeLabel } from "@/lib/auth/account-lookup";
import { isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import { dispatchEmailOtp } from "@/lib/auth/otp-mailer";

const registerSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").transform((value) => value.toLowerCase()),
  password: z.string().min(8, "Password must be at least 8 characters.").max(72, "Password must be 72 characters or fewer."),
  display_name: z.string().trim().min(2, "Enter your name.").max(80),
  username: z
    .string()
    .trim()
    .refine(isValidUsernameBody, "Username must be 3–30 characters and use only letters, numbers, or underscores.")
    .transform(normalizeInfinityUsername),
  account_type: z.enum(["personal", "student", "creator", "business"]).default("personal"),
});

function apiError(message: string, status: number, code: string) {
  return NextResponse.json({ success: false, error: { code, message } }, { status });
}

export async function POST(request: Request) {
  try {
    const parsed = registerSchema.safeParse(await request.json());
    if (!parsed.success) {
      return apiError(parsed.error.issues[0]?.message || "Check your registration details.", 400, "VALIDATION_ERROR");
    }

    const { email, display_name, username, account_type } = parsed.data;
    if (account_type === "student") {
      await ensureStudentAccountTypeSchema();
      await ensureStudentSchema();
    } else if (account_type === "creator") {
      await ensureWorkerSchema();
    }
    await ensureAccountEmailUniquenessSchema();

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

    const supabase = await createClient();
    const dispatch = await dispatchEmailOtp({
      email,
      mode: "register",
      account_type,
      display_name,
      username,
      admin,
      supabase,
    });

    if (!dispatch.sent) {
      return apiError(
        dispatch.errorMessage || "Could not send the 6-digit verification code. Please try again.",
        dispatch.httpStatus || 502,
        dispatch.errorCode || "OTP_SEND_FAILED",
      );
    }

    return NextResponse.json({
      success: true,
      requiresOtp: true,
      message: `A 6-digit verification code has been sent to ${email}. Enter it below to complete registration (check spam if not in inbox).`,
      data: {
        email,
        username,
        account_type,
        expires_in: dispatch.expiresInSeconds,
        provider: dispatch.provider,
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
