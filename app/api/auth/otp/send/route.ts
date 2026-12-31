import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureStudentAccountTypeSchema } from "@/lib/supabase/ensure-student-account-type";
import { ensureGovernmentAccountTypeSchema } from "@/lib/supabase/ensure-government-account-type";
import { ensureStudentSchema } from "@/lib/supabase/ensure-student-schema";
import { ensureAccountEmailUniquenessSchema } from "@/lib/supabase/ensure-account-email-uniqueness";
import { findProfileByEmailAndType, findProfilesByEmail, getAccountTypeLabel } from "@/lib/auth/account-lookup";
import { z } from "zod";
import { isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import { isSmtpConfigured, sendEmailOtp } from "@/lib/auth/otp-mailer";
import { background, withTimeout } from "@/lib/supabase/bounded";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const sendOtpSchema = z.object({
  email: z.string().email("Enter a valid email address.").transform((value) => value.trim().toLowerCase()),
  account_type: z.enum(["personal", "student", "creator", "business", "government"]).default("personal"),
  mode: z.enum(["login", "register", "reset"]).default("login"),
  display_name: z.string().trim().min(2).max(80).optional(),
  government_designation: z.string().trim().max(120).optional(),
  username: z
    .string()
    .trim()
    .refine(isValidUsernameBody, "Username must be 3–30 characters and use only letters, numbers, or underscores.")
    .transform(normalizeInfinityUsername)
    .optional(),
});

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`otp-send:${getClientIp(request)}`, 5, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const body = await request.json();
    const parsed = sendOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Invalid registration details." } },
        { status: 400 },
      );
    }

    const { email, account_type, mode, display_name, username } = parsed.data;
    // Schema self-healing runs in the background so a slow/unreachable DB
    // can never stall OTP delivery (migrations 063-068 already applied these).
    background(async () => {
      if (account_type === "student") {
        await ensureStudentAccountTypeSchema();
        await withTimeout(ensureStudentSchema(), 8000, false);
      }
      if (account_type === "government") {
        await ensureGovernmentAccountTypeSchema();
      }
      await ensureAccountEmailUniquenessSchema();
    });

    if (mode === "register" && (!display_name || !username)) {
      return NextResponse.json(
        { success: false, error: { code: "REGISTRATION_DETAILS_REQUIRED", message: "Enter your name and username before continuing." } },
        { status: 400 },
      );
    }

    const admin = createAdminClient();

    if (mode === "register") {
      if (username) {
        const rawUsernameBody = stripUsernamePrefix(username);
        const { data: usernameOwner } = await admin
          .from("profiles")
          .select("id")
          .in("username", [username, rawUsernameBody])
          .maybeSingle();

        if (usernameOwner) {
          return NextResponse.json(
            { success: false, error: { code: "USERNAME_TAKEN", message: "That username is already taken. Choose another username." } },
            { status: 409 },
          );
        }
      }

      const existingForType = await findProfileByEmailAndType(admin, email, account_type);
      if (existingForType) {
        const { data: authUserRes } = await admin.auth.admin.getUserById(existingForType.id);
        const isConfirmed = Boolean(authUserRes?.user?.email_confirmed_at || existingForType.username);
        if (isConfirmed) {
          const label = getAccountTypeLabel(account_type);
          return NextResponse.json(
            {
              success: false,
              error: {
                code: "EMAIL_ALREADY_REGISTERED",
                message: `A ${label} account with this email already exists. Sign in instead or choose a different account type.`,
              },
            },
            { status: 409 },
          );
        }
      }
    } else {
      const existingForType = await findProfileByEmailAndType(admin, email, account_type);
      if (!existingForType) {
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
    }

    if (isSmtpConfigured()) {
      try {
        const { expiresInSeconds } = await sendEmailOtp(email, mode === "register" ? "register" : "login");
        return NextResponse.json({
          success: true,
          message: `A 6-digit verification code has been sent to ${email}. Check your inbox (and spam folder).`,
          data: { email, account_type, expires_in: expiresInSeconds },
        });
      } catch (smtpErr) {
        console.error("Send OTP email failed:", smtpErr);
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

    const { data: existingPrimaryAuthId } = await admin.rpc("get_auth_user_id_by_email", { p_email: email });
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        // Do not silently create or overwrite an existing auth user when another account type already uses this email.
        shouldCreateUser: mode === "register" && !existingPrimaryAuthId,
        ...(mode === "register" && !existingPrimaryAuthId
          ? {
              data: {
                account_type,
                display_name,
                username,
                real_email: email,
              },
            }
          : {}),
      },
    });

    if (error) {
      console.error("Supabase OTP send error:", error.message);
      const normalizedMessage = error.message.toLowerCase();
      const isMissingLoginAccount = (mode === "login" || mode === "reset") && (
        normalizedMessage.includes("user not found") ||
        normalizedMessage.includes("no user") ||
        normalizedMessage.includes("not registered")
      );
      return NextResponse.json(
        {
          success: false,
          error: {
            code: isMissingLoginAccount ? "ACCOUNT_NOT_FOUND" : "OTP_SEND_FAILED",
            message: isMissingLoginAccount
              ? "No account was found for this email. Switch to Create account to register."
              : error.message || "Could not send the verification code. Please try again.",
          },
        },
        { status: isMissingLoginAccount ? 404 : 500 },
      );
    }

    return NextResponse.json({
      success: true,
      message: `A 6-digit verification code has been sent to ${email}. Check your inbox (and spam folder).`,
      data: { email, account_type, expires_in: 600 },
    });
  } catch (error) {
    console.error("Send OTP error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "An unexpected error occurred. Please try again." } },
      { status: 500 },
    );
  }
}
