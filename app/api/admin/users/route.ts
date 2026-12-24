import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";
import { getAdminSupabase } from "@/lib/admin/supabase-admin";
import { saveUserPasswordHash } from "@/lib/auth/password";

export const runtime = "nodejs";

type AuthUserRecord = {
  id: string;
  email?: string;
  created_at?: string;
  last_sign_in_at?: string | null;
  banned_until?: string | null;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
};

async function listAllAuthUsers() {
  const supabase = getAdminSupabase();
  const allUsers: AuthUserRecord[] = [];
  let page = 1;
  const perPage = 1000;

  while (page <= 10) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) break;
    const batch = (data?.users || []) as AuthUserRecord[];
    allUsers.push(...batch);
    if (batch.length < perPage) break;
    page += 1;
  }

  return allUsers;
}

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = getAdminSupabase();
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get("q") || "").trim().toLowerCase();
    const filter = (searchParams.get("filter") || "all").trim().toLowerCase();

    const [
      authUsers,
      { data: profiles, error: profilesErr },
      { data: businesses },
      { data: workers },
      { data: adminRoles },
    ] = await Promise.all([
      listAllAuthUsers(),
      supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("business_profiles").select("user_id, business_name"),
      supabase.from("worker_profiles").select("user_id, name, profession"),
      supabase.from("admin_roles").select("user_id, role, is_active"),
    ]);

    if (profilesErr) {
      return NextResponse.json({ error: profilesErr.message }, { status: 500 });
    }

    const authMap = new Map<string, AuthUserRecord>();
    for (const u of authUsers) {
      authMap.set(u.id, u);
    }

    const bizMap = new Map<string, { user_id: string; business_name?: string | null }>();
    for (const b of businesses || []) {
      bizMap.set(String(b.user_id), {
        user_id: String(b.user_id),
        business_name: b.business_name ? String(b.business_name) : null,
      });
    }

    const workMap = new Map<
      string,
      { user_id: string; name?: string | null; profession?: string | null }
    >();
    for (const w of workers || []) {
      workMap.set(String(w.user_id), {
        user_id: String(w.user_id),
        name: w.name ? String(w.name) : null,
        profession: w.profession ? String(w.profession) : null,
      });
    }

    const roleMap = new Map<
      string,
      { user_id: string; role: string; is_active: boolean }
    >();
    for (const r of adminRoles || []) {
      roleMap.set(String(r.user_id), {
        user_id: String(r.user_id),
        role: String(r.role || ""),
        is_active: Boolean(r.is_active),
      });
    }

    const profileIds = new Set((profiles || []).map((p) => String(p.id)));

    const orphanAuthRows = authUsers
      .filter((u) => !profileIds.has(u.id))
      .map((u) => ({
        id: u.id,
        username: String(u.user_metadata?.username || ""),
        display_name: String(
          u.user_metadata?.display_name ||
            u.user_metadata?.full_name ||
            "(No Profile Row)"
        ),
        bio: "",
        avatar_url: null,
        location: null,
        account_type: "personal",
        is_verified: false,
        verification_tier: "none",
        contact_phone: null,
        contact_email: u.email || null,
        created_at: u.created_at || null,
      }));

    const combined = [...(profiles || []), ...orphanAuthRows].map((p) => {
      const id = String(p.id);
      const authUser = authMap.get(id);
      const biz = bizMap.get(id);
      const work = workMap.get(id);
      const roleRec = roleMap.get(id);
      const bannedUntil = authUser?.banned_until || null;
      const isBanned = Boolean(
        bannedUntil && new Date(bannedUntil).getTime() > Date.now()
      );

      return {
        ...p,
        email: authUser?.email || p.contact_email || "",
        last_sign_in_at: authUser?.last_sign_in_at || null,
        email_confirmed_at: authUser?.email_confirmed_at || null,
        banned_until: bannedUntil,
        is_banned: isBanned,
        has_business: Boolean(biz),
        business_name: biz?.business_name || null,
        has_work: Boolean(work),
        work_profession: work?.profession || work?.name || null,
        admin_role: roleRec?.is_active ? roleRec.role : null,
      };
    });

    const filtered = combined.filter((u) => {
      if (filter === "personal" && u.account_type !== "personal") return false;
      if (filter === "creator" && u.account_type !== "creator") return false;
      if (filter === "student" && u.account_type !== "student") return false;
      if (filter === "business" && u.account_type !== "business") return false;
      if (filter === "government" && u.account_type !== "government") return false;
      if (filter === "company" && u.account_type !== "company") return false;
      if (filter === "has_business" && !u.has_business) return false;
      if (filter === "has_work" && !u.has_work) return false;
      if (filter === "verified" && !u.is_verified) return false;
      if (filter === "banned" && !u.is_banned) return false;

      if (!q) return true;
      const haystack = [
        u.id,
        u.email,
        u.username,
        u.display_name,
        u.contact_phone,
        u.contact_email,
        u.location,
        u.business_name,
        u.work_profession,
        u.account_type,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    return NextResponse.json({ users: filtered, total: filtered.length });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load users" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = getAdminSupabase();
    const body = await req.json();

    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const password = String(body.password || "");
    const rawUsername = String(body.username || "").trim();
    const displayName = String(body.display_name || "").trim();
    const accountTypeRaw = String(body.account_type || "personal").trim();
    const accountType = ["personal", "student", "creator", "business", "government", "company"].includes(
      accountTypeRaw
    )
      ? accountTypeRaw
      : "personal";
    const contactPhone = String(body.contact_phone || "").trim() || null;

    if (!email || password.length < 6) {
      return NextResponse.json(
        { error: "Valid email and password (minimum 6 characters) are required." },
        { status: 400 }
      );
    }

    const { data: created, error: createErr } =
      await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          username: rawUsername || undefined,
          display_name: displayName || undefined,
          account_type: accountType,
        },
      });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: createErr?.message || "Failed to create auth user." },
        { status: 400 }
      );
    }

    const userId = created.user.id;

    // Sync bcrypt password hash in user_credentials so password login works immediately
    await saveUserPasswordHash(supabase, userId, password);

    const profilePayload: Record<string, unknown> = {
      id: userId,
      display_name: displayName || email.split("@")[0],
      account_type: accountType,
      contact_email: email,
      contact_phone: contactPhone,
    };
    if (rawUsername) {
      profilePayload.username = rawUsername;
    }

    const { error: profErr } = await supabase
      .from("profiles")
      .upsert(profilePayload, { onConflict: "id" });

    if (profErr) {
      return NextResponse.json(
        {
          error: `Auth user created (${userId}), but profile update failed: ${profErr.message}`,
        },
        { status: 400 }
      );
    }

    await Promise.all([
      supabase
        .from("user_settings")
        .upsert({ user_id: userId }, { onConflict: "user_id" }),
      supabase
        .from("user_privacy_settings")
        .upsert({ user_id: userId }, { onConflict: "user_id" }),
    ]);

    return NextResponse.json({ user: created.user });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create user" },
      { status: 500 }
    );
  }
}
