import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
};

export async function GET() {
  const supabase = await createClient();

  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  // Use admin client after verifying the session cookie so RLS can never hide
  // the authenticated user's own profile row on reload or navigation.
  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    return NextResponse.json(
      { success: false, error: { code: "NOT_FOUND", message: "Profile not found" } },
      { status: 404, headers: NO_STORE_HEADERS },
    );
  }

  const resolvedEmail =
    (profile as { email?: string | null } | null)?.email ||
    (user.user_metadata?.real_email as string | undefined) ||
    user.email;

  return NextResponse.json(
    {
      success: true,
      data: {
        user: {
          id: user.id,
          email: resolvedEmail,
          email_confirmed_at: user.email_confirmed_at,
          created_at: user.created_at,
          last_sign_in_at: user.last_sign_in_at,
        },
        profile,
      },
    },
    { headers: NO_STORE_HEADERS },
  );
}
