import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureStudentAccountTypeSchema } from "@/lib/supabase/ensure-student-account-type";
import { ensureGovernmentAccountTypeSchema } from "@/lib/supabase/ensure-government-account-type";
import { ensureStudentSchema } from "@/lib/supabase/ensure-student-schema";
import { ensureUsersProfileSchema } from "@/lib/supabase/ensure-users-profile-schema";
import { ensureUserNetwork } from "@/lib/supabase/ensure-user-network";
import { ensureAccountEmailUniquenessSchema } from "@/lib/supabase/ensure-account-email-uniqueness";
import {
  buildScopedAuthEmail,
  findProfileByEmailAndType,
  findProfilesByEmail,
  getAccountTypeLabel,
} from "@/lib/auth/account-lookup";
import { z } from "zod";
import { saveUserPasswordHash } from "@/lib/auth/password";
import { isSmtpConfigured, verifyEmailOtp } from "@/lib/auth/otp-mailer";
import { background, withTimeout } from "@/lib/supabase/bounded";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { toClientSession } from "@/lib/client-session";
import {
  INFINITY_USERNAME_PREFIX,
  isValidUsernameBody,
  normalizeInfinityUsername,
  stripUsernamePrefix,
} from "@/lib/auth/username";

const verifyOtpSchema = z.object({
  email: z.string().email("Invalid email address").transform((value) => value.trim().toLowerCase()),
  otp: z.string().regex(/^\d{6}$/, "OTP must be 6 digits"),
  account_type: z.enum(["personal", "student", "creator", "business", "government"]).default("personal"),
  phone: z.string().trim().max(32).optional(),
  government_designation: z.string().trim().max(120).optional(),
  mode: z.enum(["login", "register", "reset"]).default("login"),
  display_name: z.string().trim().min(2).max(80).optional(),
  username: z
    .string()
    .trim()
    .refine(isValidUsernameBody, "Username must be 3–30 characters and use only letters, numbers, or underscores.")
    .transform(normalizeInfinityUsername)
    .optional(),
  password: z.string().min(8, "Password must be at least 8 characters.").max(72).optional(),
});

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`otp-verify:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const body = await request.json();
    const parsed = verifyOtpSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Invalid verification request." } },
        { status: 400 },
      );
    }

    const { email, otp, account_type, mode, display_name, username, password, phone, government_designation } = parsed.data;
    const cleanPhone = (phone || "").trim();
    // Schema self-healing runs in the background so a slow/unreachable DB
    // can never stall OTP verification (migrations 063-068 already applied these).
    background(async () => {
      if (account_type === "student") await ensureStudentAccountTypeSchema();
      if (account_type === "government") await ensureGovernmentAccountTypeSchema();
      await ensureAccountEmailUniquenessSchema();
    });

    if (mode === "register" && (!display_name || !username)) {
      return NextResponse.json(
        { success: false, error: { code: "REGISTRATION_DETAILS_REQUIRED", message: "Your name and username are required to finish registration." } },
        { status: 400 },
      );
    }

    if (mode === "reset" && !password) {
      return NextResponse.json(
        { success: false, error: { code: "PASSWORD_REQUIRED", message: "Enter your new password (at least 8 characters)." } },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const adminClient = createAdminClient();

    if (mode === "register") {
      // One email = one account per account_type.
      const existingForType = await findProfileByEmailAndType(adminClient, email, account_type);
      if (existingForType) {
        const { data: existingAuthRes } = await adminClient.auth.admin.getUserById(existingForType.id);
        const isConfirmed = Boolean(existingAuthRes?.user?.email_confirmed_at || existingForType.username);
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
    }

    let user: any = null;
    let session: any = null;
    let targetAuthEmail = email;

    if (isSmtpConfigured()) {
      const otpCheck = await verifyEmailOtp(email, otp, mode === "register" ? "register" : "login");
      if (!otpCheck.valid) {
        return NextResponse.json(
          { success: false, error: { code: "INVALID_OTP", message: otpCheck.message || "Invalid or expired 6-digit verification code." } },
          { status: 400 },
        );
      }

      if (mode === "register") {
        const userPassword = password || crypto.randomUUID();
        const { data: primaryAuthId } = await adminClient.rpc("get_auth_user_id_by_email", { p_email: email });

        if (!primaryAuthId) {
          targetAuthEmail = email;
          const { error: createErr } = await adminClient.auth.admin.createUser({
            email: targetAuthEmail,
            password: userPassword,
            email_confirm: true,
            user_metadata: { account_type, display_name, username, real_email: email },
          });
          if (createErr) {
            return NextResponse.json(
              { success: false, error: { code: "ACCOUNT_CREATE_FAILED", message: createErr.message } },
              { status: 500 },
            );
          }
        } else {
          // Check whether primaryAuthId is an incomplete signup for this same account_type or belongs to another account_type.
          const { data: primaryProfile } = await adminClient
            .from("profiles")
            .select("id, account_type, username")
            .eq("id", primaryAuthId)
            .maybeSingle();

          const canReusePrimary =
            !primaryProfile ||
            (primaryProfile.account_type === account_type && !primaryProfile.username);

          if (canReusePrimary) {
            targetAuthEmail = email;
            const { error: updateErr } = await adminClient.auth.admin.updateUserById(primaryAuthId, {
              password: userPassword,
              email_confirm: true,
              user_metadata: { account_type, display_name, username, real_email: email },
            });
            if (updateErr) {
              return NextResponse.json(
                { success: false, error: { code: "ACCOUNT_CREATE_FAILED", message: updateErr.message } },
                { status: 500 },
              );
            }
          } else {
            // Email is already used by another account_type; create an isolated auth user for this account_type.
            targetAuthEmail = buildScopedAuthEmail(email, account_type);
            const { data: scopedAuthId } = await adminClient.rpc("get_auth_user_id_by_email", { p_email: targetAuthEmail });
            if (scopedAuthId) {
              const { error: updateScopedErr } = await adminClient.auth.admin.updateUserById(scopedAuthId, {
                password: userPassword,
                email_confirm: true,
                user_metadata: { account_type, display_name, username, real_email: email },
              });
              if (updateScopedErr) {
                return NextResponse.json(
                  { success: false, error: { code: "ACCOUNT_CREATE_FAILED", message: updateScopedErr.message } },
                  { status: 500 },
                );
              }
            } else {
              const { error: createScopedErr } = await adminClient.auth.admin.createUser({
                email: targetAuthEmail,
                password: userPassword,
                email_confirm: true,
                user_metadata: { account_type, display_name, username, real_email: email },
              });
              if (createScopedErr) {
                return NextResponse.json(
                  { success: false, error: { code: "ACCOUNT_CREATE_FAILED", message: createScopedErr.message } },
                  { status: 500 },
                );
              }
            }
          }
        }
      } else {
        // mode === "login"
        const matchedProfile = await findProfileByEmailAndType(adminClient, email, account_type);
        if (!matchedProfile) {
          const otherProfiles = await findProfilesByEmail(adminClient, email);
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

        const { data: authUserRes, error: authLookupErr } = await adminClient.auth.admin.getUserById(matchedProfile.id);
        if (authLookupErr || !authUserRes?.user?.email) {
          return NextResponse.json(
            { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not locate your account credentials. Please try again." } },
            { status: 500 },
          );
        }
        targetAuthEmail = authUserRes.user.email;

        // IMPORTANT: On password reset, update Supabase Auth password and bcrypt hash
        // BEFORE minting the magiclink session below. Calling admin.updateUserById({ password })
        // after verifyOtp can revoke/invalidate the freshly issued session, causing /api/auth/me
        // to return 401 on the very next page load or refresh.
        if (mode === "reset" && password) {
          const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(matchedProfile.id, {
            password,
          });
          if (authUpdateError) {
            console.error("Reset password auth update error:", authUpdateError.message);
            return NextResponse.json(
              { success: false, error: { code: "PASSWORD_RESET_FAILED", message: "Could not update your password. Please try again." } },
              { status: 500 },
            );
          }

          const { error: credError } = await saveUserPasswordHash(adminClient, matchedProfile.id, password);
          if (credError) {
            console.error("Reset password bcrypt save error:", credError);
            return NextResponse.json(
              { success: false, error: { code: "CREDENTIAL_SAVE_FAILED", message: "Could not save your new encrypted password. Please try again." } },
              { status: 503 },
            );
          }
        }
      }

      // Issue a real cookie-backed Supabase session without sending a Supabase email.
      const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
        type: "magiclink",
        email: targetAuthEmail,
      });

      const tokenHash = linkData?.properties?.hashed_token;
      if (linkError || !tokenHash) {
        console.error("Session link generation failed:", linkError?.message);
        return NextResponse.json(
          { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not start your session. Please try again." } },
          { status: 500 },
        );
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: "magiclink",
      });

      if (sessionError || !sessionData.user) {
        console.error("Session verification failed:", sessionError?.message);
        return NextResponse.json(
          { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not sign you in after verification. Please try again." } },
          { status: 500 },
        );
      }

      user = sessionData.user;
      session = sessionData.session;
    } else {
      const { data: authData, error: authError } = await supabase.auth.verifyOtp({
        email,
        token: otp,
        type: "email",
      });

      if (authError || !authData.user) {
        return NextResponse.json(
          { success: false, error: { code: "INVALID_OTP", message: "Invalid or expired 6-digit verification code. Please try again." } },
          { status: 400 },
        );
      }

      if (mode === "register") {
        const { data: verifiedProfile } = await adminClient
          .from("profiles")
          .select("id, account_type, username")
          .eq("id", authData.user.id)
          .maybeSingle();

        const belongsToAnotherType = Boolean(
          verifiedProfile && verifiedProfile.account_type !== account_type && verifiedProfile.username,
        );

        if (belongsToAnotherType) {
          // Do not overwrite the existing account; create an isolated scoped auth user for this account_type.
          await supabase.auth.signOut();
          const scopedEmail = buildScopedAuthEmail(email, account_type);
          const userPassword = password || crypto.randomUUID();
          const { data: existingScopedId } = await adminClient.rpc("get_auth_user_id_by_email", { p_email: scopedEmail });
          if (existingScopedId) {
            await adminClient.auth.admin.updateUserById(existingScopedId, {
              password: userPassword,
              email_confirm: true,
              user_metadata: { account_type, display_name, username, real_email: email },
            });
          } else {
            await adminClient.auth.admin.createUser({
              email: scopedEmail,
              password: userPassword,
              email_confirm: true,
              user_metadata: { account_type, display_name, username, real_email: email },
            });
          }

          const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
            type: "magiclink",
            email: scopedEmail,
          });
          const tokenHash = linkData?.properties?.hashed_token;
          if (linkError || !tokenHash) {
            return NextResponse.json(
              { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not start your session. Please try again." } },
              { status: 500 },
            );
          }
          const { data: scopedSession, error: scopedSessionErr } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "magiclink",
          });
          if (scopedSessionErr || !scopedSession.user) {
            return NextResponse.json(
              { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not sign you in after verification. Please try again." } },
              { status: 500 },
            );
          }
          user = scopedSession.user;
          session = scopedSession.session;
        } else {
          user = authData.user;
          session = authData.session;
          if (password) {
            const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(user.id, {
              password,
              user_metadata: { ...user.user_metadata, account_type, display_name, username, real_email: email },
            });
            if (authUpdateError) {
              console.error("Auth password update error:", authUpdateError.message);
              await supabase.auth.signOut();
              return NextResponse.json(
                { success: false, error: { code: "PASSWORD_SAVE_FAILED", message: "Could not save your password. Please try again." } },
                { status: 500 },
              );
            }
          }
        }
      } else {
        // mode === "login" with Supabase OTP fallback: switch to the matched account_type if different from primary auth user.
        const matchedProfile = await findProfileByEmailAndType(adminClient, email, account_type);
        if (!matchedProfile) {
          await supabase.auth.signOut();
          const otherProfiles = await findProfilesByEmail(adminClient, email);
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
            { success: false, error: { code: "ACCOUNT_NOT_FOUND", message: "No account was found for this email." } },
            { status: 404 },
          );
        }

        if (mode === "reset" && password) {
          await supabase.auth.signOut();
          const { error: authUpdateError } = await adminClient.auth.admin.updateUserById(matchedProfile.id, {
            password,
          });
          if (authUpdateError) {
            console.error("Reset password auth update error:", authUpdateError.message);
            return NextResponse.json(
              { success: false, error: { code: "PASSWORD_RESET_FAILED", message: "Could not update your password. Please try again." } },
              { status: 500 },
            );
          }
          const { error: credError } = await saveUserPasswordHash(adminClient, matchedProfile.id, password);
          if (credError) {
            console.error("Reset password bcrypt save error:", credError);
            return NextResponse.json(
              { success: false, error: { code: "CREDENTIAL_SAVE_FAILED", message: "Could not save your new encrypted password. Please try again." } },
              { status: 503 },
            );
          }
        }

        if (matchedProfile.id !== authData.user.id || (mode === "reset" && password)) {
          if (!(mode === "reset" && password)) {
            await supabase.auth.signOut();
          }
          const { data: targetAuthUser } = await adminClient.auth.admin.getUserById(matchedProfile.id);
          const targetEmail = targetAuthUser?.user?.email;
          if (!targetEmail) {
            return NextResponse.json(
              { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not locate your account. Please try again." } },
              { status: 500 },
            );
          }
          const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
            type: "magiclink",
            email: targetEmail,
          });
          const tokenHash = linkData?.properties?.hashed_token;
          if (linkError || !tokenHash) {
            return NextResponse.json(
              { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not start your session. Please try again." } },
              { status: 500 },
            );
          }
          const { data: targetSession, error: targetSessionErr } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: "magiclink",
          });
          if (targetSessionErr || !targetSession.user) {
            return NextResponse.json(
              { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Could not sign you in after verification. Please try again." } },
              { status: 500 },
            );
          }
          user = targetSession.user;
          session = targetSession.session;
        } else {
          user = authData.user;
          session = authData.session;
        }
      }
    }

    // On registration, persist the bcrypt password hash in user_credentials via pgcrypto.
    // (For mode === "reset", password and bcrypt hash are already saved before session creation.)
    if (mode === "register" && password) {
      const { error: credError } = await saveUserPasswordHash(adminClient, user.id, password);
      if (credError) {
        console.error("Bcrypt credential save error:", credError);
        await supabase.auth.signOut();
        return NextResponse.json(
          { success: false, error: { code: "CREDENTIAL_SAVE_FAILED", message: "Could not save your encrypted password. Apply migration 030_user_credentials_bcrypt.sql and try again." } },
          { status: 503 },
        );
      }
    }

    const { data: existingProfile, error: profileLookupError } = await adminClient
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (profileLookupError) {
      console.error("Profile lookup error:", profileLookupError.message);
      await supabase.auth.signOut();
      return NextResponse.json(
        { success: false, error: { code: "PROFILE_LOOKUP_FAILED", message: "Could not load your account. Please try again." } },
        { status: 500 },
      );
    }

    const emailName = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "") || "user";
    const generatedUsername = `${INFINITY_USERNAME_PREFIX}${emailName.slice(0, 20)}_${user.id.slice(0, 8)}`;
    const metadataAccountType = user.user_metadata?.account_type;
    const isNewAccountWithTriggerDefault = Boolean(
      existingProfile &&
      existingProfile.account_type === "personal" &&
      account_type !== "personal" &&
      metadataAccountType === account_type,
    );

    if (existingProfile && existingProfile.account_type !== account_type && !isNewAccountWithTriggerDefault) {
      await supabase.auth.signOut();
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "ACCOUNT_TYPE_MISMATCH",
            message: `This email is registered as ${getAccountTypeLabel(existingProfile.account_type)}. Select the matching account type to sign in.`,
          },
        },
        { status: 400 },
      );
    }

    const rawUsernameInput = username || user.user_metadata?.username || "";
    const requestedUsername = rawUsernameInput ? normalizeInfinityUsername(rawUsernameInput) : "";
    const requestedDisplayName = (display_name || user.user_metadata?.display_name || "").trim();

    if (mode === "register" && requestedUsername) {
      const rawBody = stripUsernamePrefix(requestedUsername);
      const { data: usernameOwner, error: usernameLookupError } = await adminClient
        .from("profiles")
        .select("id")
        .in("username", [requestedUsername, rawBody])
        .neq("id", user.id)
        .maybeSingle();

      if (usernameLookupError) {
        console.error("Username lookup error:", usernameLookupError.message);
        await supabase.auth.signOut();
        return NextResponse.json(
          { success: false, error: { code: "USERNAME_CHECK_FAILED", message: "Could not check that username. Please try again." } },
          { status: 500 },
        );
      }

      if (usernameOwner) {
        await supabase.auth.signOut();
        return NextResponse.json(
          { success: false, error: { code: "USERNAME_TAKEN", message: "That username is already taken. Go back, choose another username and request a new code." } },
          { status: 409 },
        );
      }
    }

    if (existingProfile) {
      const profileUpdates: Record<string, string> = { updated_at: new Date().toISOString() };
      if (!existingProfile.username) profileUpdates.username = requestedUsername || generatedUsername;
      if (!existingProfile.display_name) profileUpdates.display_name = requestedDisplayName || emailName;
      if (!existingProfile.email) profileUpdates.email = email;
      if (isNewAccountWithTriggerDefault) profileUpdates.account_type = account_type;
      if (cleanPhone) profileUpdates.contact_phone = cleanPhone;
      if (account_type === "government" && government_designation) profileUpdates.government_designation = government_designation;

      if (Object.keys(profileUpdates).length > 1) {
        const { error: updateError } = await adminClient
          .from("profiles")
          .update(profileUpdates)
          .eq("id", user.id);

        if (updateError) {
          console.error("Profile update error:", updateError.message);
          await supabase.auth.signOut();
          const isUniqueConflict = updateError.code === "23505";
          const isEmailConflict = isUniqueConflict && updateError.message.includes("profiles_email_account_type_uidx");
          return NextResponse.json(
            {
              success: false,
              error: {
                code: isEmailConflict ? "EMAIL_ALREADY_REGISTERED" : isUniqueConflict ? "USERNAME_TAKEN" : "PROFILE_UPDATE_FAILED",
                message: isEmailConflict
                  ? `A ${getAccountTypeLabel(account_type)} account with this email already exists. Sign in instead.`
                  : isUniqueConflict
                    ? "That username is already taken. Go back, choose another username and request a new code."
                    : "Your account profile could not be saved. Please try again.",
              },
            },
            { status: isUniqueConflict ? 409 : 500 },
          );
        }
      }
    } else {
      const { error: profileError } = await adminClient.from("profiles").insert({
        id: user.id,
        username: requestedUsername || generatedUsername,
        display_name: requestedDisplayName || emailName,
        account_type,
        email,
        ...(cleanPhone ? { contact_phone: cleanPhone } : {}),
        ...(account_type === "government" && government_designation ? { government_designation } : {}),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      if (profileError) {
        console.error("Profile creation error:", profileError);
        await supabase.auth.signOut();
        const isUniqueConflict = profileError.code === "23505";
        const isEmailConflict = isUniqueConflict && String(profileError.message || "").includes("profiles_email_account_type_uidx");
        return NextResponse.json(
          {
            success: false,
            error: {
              code: isEmailConflict ? "EMAIL_ALREADY_REGISTERED" : isUniqueConflict ? "USERNAME_TAKEN" : "PROFILE_CREATION_FAILED",
              message: isEmailConflict
                ? `A ${getAccountTypeLabel(account_type)} account with this email already exists. Sign in instead.`
                : isUniqueConflict
                  ? "That username is already taken. Go back, choose another username and request a new code."
                  : "Your account could not be created. Please try again.",
            },
          },
          { status: isUniqueConflict ? 409 : 500 },
        );
      }

      await adminClient.from("user_settings").upsert({
        user_id: user.id,
        theme: "system",
        language: "en",
        email_notifications: true,
        push_notifications: true,
        show_online_status: true,
        allow_direct_messages: "followers",
        media_autoplay: true,
        data_saver: false,
      }, { onConflict: "user_id" });

      await adminClient.from("user_privacy_settings").upsert({
        user_id: user.id,
        account_visibility: "public",
        show_profile_to: "everyone",
        show_posts_to: "everyone",
        show_followers_list: true,
        show_following_list: true,
        allow_tagging: "followers",
        allow_mentions: "followers",
        show_read_receipts: true,
        index_profile_in_search: true,
      }, { onConflict: "user_id" });
    }

    const { data: profile } = await adminClient
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (profile) {
      // Best-effort profile seeding (network row + per-type profile row)
      // runs after the response so OTP verification stays fast; each page
      // also creates its profile row lazily on first load.
      const seededProfile = profile;
      const seededUserId = user.id;
      const seededName = profile.display_name || requestedDisplayName || emailName;
      background(async () => {
        await ensureUserNetwork(adminClient, seededProfile).catch(() => null);
        if (seededProfile.account_type === "student") {
          try {
            await withTimeout(ensureStudentSchema(), 8000, false);
            await adminClient
              .from("student_profiles")
              .upsert(
                { user_id: seededUserId, name: seededName },
                { onConflict: "user_id", ignoreDuplicates: true },
              );
          } catch (studentInitErr) {
            console.warn("Student profile init skipped:", studentInitErr);
          }
        } else if (seededProfile.account_type === "creator") {
          try {
            await adminClient
              .from("worker_profiles")
              .upsert(
                { user_id: seededUserId, name: seededName },
                { onConflict: "user_id", ignoreDuplicates: true },
              );
          } catch (workerInitErr) {
            console.warn("Worker profile init skipped:", workerInitErr);
          }
        } else if (seededProfile.account_type === "business") {
          try {
            await adminClient
              .from("business_profiles")
              .upsert(
                { user_id: seededUserId, business_name: seededName },
                { onConflict: "user_id", ignoreDuplicates: true },
              );
          } catch (bizInitErr) {
            console.warn("Business profile init skipped:", bizInitErr);
          }
        } else if (seededProfile.account_type === "personal") {
          try {
            await withTimeout(ensureUsersProfileSchema(), 8000, false);
            await adminClient
              .from("users_profile")
              .upsert(
                {
                  user_id: seededUserId,
                  display_name: seededName,
                  username: seededProfile.username || requestedUsername || generatedUsername,
                  email,
                },
                { onConflict: "user_id", ignoreDuplicates: true },
              );
          } catch (personalInitErr) {
            console.warn("Personal users_profile init skipped:", personalInitErr);
          }
        }
      });
    }

    const { data: settings } = await adminClient
      .from("user_settings")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    const { data: privacy } = await adminClient
      .from("user_privacy_settings")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    const resolvedResponseEmail = profile?.email || user.user_metadata?.real_email || email;

    return NextResponse.json({
      success: true,
      message: mode === "register" ? "Account created successfully" : mode === "reset" ? "Password reset successful" : "Login successful",
      data: {
        user: {
          id: user.id,
          email: resolvedResponseEmail,
          email_confirmed_at: user.email_confirmed_at,
          created_at: user.created_at,
          last_sign_in_at: user.last_sign_in_at,
        },
        profile,
        settings,
        privacy,
        // Never send access/refresh tokens to the client (the login page
        // persists this payload to localStorage). Real auth lives in the
        // httpOnly Supabase cookies set above.
        session: toClientSession({ session }).session,
      },
    });
  } catch (error) {
    console.error("Verify OTP error:", error);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } },
      { status: 500 },
    );
  }
}
