import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureCompanyAccountTypeSchema } from "@/lib/supabase/ensure-company-account-type";
import { ensureUserNetwork } from "@/lib/supabase/ensure-user-network";
import { isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import { verifyEmailOtp } from "@/lib/auth/otp-mailer";
import { saveUserPasswordHash } from "@/lib/auth/password";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const ALLOWED_EMAIL = "universalcompanyteam@gmail.com";

const verifySeedSchema = z.object({
  display_name: z.string().trim().min(2, "Enter the company page name.").max(80),
  username: z
    .string()
    .trim()
    .refine(isValidUsernameBody, "UNIQUE IDL must be 3–30 characters using only letters, numbers, or underscores.")
    .transform(normalizeInfinityUsername),
  email: z.string().trim().email("Enter a valid email address.").transform((v) => v.toLowerCase()),
  phone: z.string().trim().max(32).optional(),
  password: z.string().min(1, "Enter the access password."),
  otp: z.string().regex(/^\d{6}$/, "OTP must be 6 digits."),
});

function buildCompanySeedAuthEmail(username: string): string {
  const safeBody = stripUsernamePrefix(username).toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 24) || "company";
  const hash = crypto.createHash("sha256").update(`${ALLOWED_EMAIL}:${safeBody}:${Date.now()}`).digest("hex").slice(0, 10);
  return `seed+${safeBody}.${hash}@infinity-acct.local`;
}

export async function POST(request: Request) {
  try {
    const rl = checkRateLimit(`company-seeds-verify:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) return await rateLimitedResponse(rl.retryAfterSeconds);

    const parsed = verifySeedSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message || "Invalid verification details." } },
        { status: 400 },
      );
    }

    const { display_name, username, email, phone, password, otp } = parsed.data;
    const cleanPhone = (phone || "").trim();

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

    const otpCheck = await verifyEmailOtp(ALLOWED_EMAIL, otp, "register");
    if (!otpCheck.valid) {
      return NextResponse.json(
        { success: false, error: { code: "INVALID_OTP", message: otpCheck.message || "Invalid or expired 6-digit verification code. Please try again." } },
        { status: 401 },
      );
    }

    await ensureCompanyAccountTypeSchema();
    const admin = createAdminClient();
    const rawBody = stripUsernamePrefix(username);
    const { data: existingUsername } = await admin
      .from("profiles")
      .select("id")
      .in("username", [username, rawBody])
      .maybeSingle();

    if (existingUsername) {
      return NextResponse.json(
        { success: false, error: { code: "USERNAME_TAKEN", message: "That UNIQUE IDL is already taken. Go back and choose another one." } },
        { status: 409 },
      );
    }

    // Use a unique scoped auth email per company seed so multiple company/business
    // pages can be created without hitting auth.users.email or profiles_email_account_type_uidx.
    const scopedAuthEmail = buildCompanySeedAuthEmail(username);
    const randomAuthPassword = crypto.randomBytes(24).toString("base64url");

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: scopedAuthEmail,
      password: randomAuthPassword,
      email_confirm: true,
      user_metadata: {
        account_type: "company",
        ...(cleanPhone ? { contact_phone: cleanPhone } : {}),
        display_name,
        username,
        company_seed: true,
        company_seed_email: ALLOWED_EMAIL,
      },
    });

    if (createError || !created?.user) {
      console.error("[company-seeds/verify] createUser failed:", createError?.message);
      return NextResponse.json(
        { success: false, error: { code: "ACCOUNT_CREATE_FAILED", message: "Could not create the company page account." } },
        { status: 500 },
      );
    }

    const userId = created.user.id;
    const nowIso = new Date().toISOString();

    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: userId,
        username,
        display_name,
        account_type: "company",
        ...(cleanPhone ? { contact_phone: cleanPhone } : {}),
        email: scopedAuthEmail,
        updated_at: nowIso,
      },
      { onConflict: "id" },
    );

    if (profileError) {
      console.error("[company-seeds/verify] profile upsert failed:", profileError.message);
      return NextResponse.json(
        { success: false, error: { code: "PROFILE_SAVE_FAILED", message: "Could not save the company page profile." } },
        { status: 500 },
      );
    }

    await admin.from("user_settings").upsert({ user_id: userId }, { onConflict: "user_id" });
    await saveUserPasswordHash(admin, userId, password).catch(() => {});
    await ensureUserNetwork(admin, {
      id: userId,
      username,
      display_name,
      account_type: "company",
    }).catch(() => {});

    // Issue a real cookie-backed Supabase session for the newly created company page.
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: scopedAuthEmail,
    });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      return NextResponse.json(
        { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Account created, but could not start session." } },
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
        { success: false, error: { code: "SESSION_CREATE_FAILED", message: "Account created, but could not sign in." } },
        { status: 500 },
      );
    }

    const { data: finalProfile } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();

    return NextResponse.json({
      success: true,
      message: "Company page created successfully.",
      data: {
        profile: finalProfile || { id: userId, username, display_name, account_type: "company" },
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
    console.error("[company-seeds/verify] Error:", err);
    return NextResponse.json(
      { success: false, error: { code: "INTERNAL_ERROR", message: "Could not verify OTP. Please try again." } },
      { status: 500 },
    );
  }
}
