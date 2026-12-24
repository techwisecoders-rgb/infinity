import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin/admin-session";
import {
  getAdminSupabase,
  purgeUserAccountCompletely,
} from "@/lib/admin/supabase-admin";
import { saveUserPasswordHash } from "@/lib/auth/password";

export const runtime = "nodejs";

const VALID_ACCOUNT_TYPES = new Set(["personal", "student", "creator", "business", "government", "company"]);
const VALID_VERIFICATION_TIERS = new Set(["none", "verified", "official"]);
const VALID_ADMIN_ROLES = new Set([
  "super_admin",
  "admin",
  "moderator",
  "support",
]);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const supabase = getAdminSupabase();

    const [
      { data: authRes },
      { data: profile },
      { data: settings },
      { data: privacySettings },
      { data: adminRole },
      { data: businessProfile },
      { data: businessCatalog },
      { data: workerProfile },
      { data: posts },
      { data: comments },
      { data: networks },
      { data: teams },
      { data: productOrders },
      { data: serviceOrders },
      { data: myselfItems },
    ] = await Promise.all([
      supabase.auth.admin.getUserById(id),
      supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
      supabase.from("user_settings").select("*").eq("user_id", id).maybeSingle(),
      supabase
        .from("user_privacy_settings")
        .select("*")
        .eq("user_id", id)
        .maybeSingle(),
      supabase.from("admin_roles").select("*").eq("user_id", id).maybeSingle(),
      supabase
        .from("business_profiles")
        .select("*")
        .eq("user_id", id)
        .maybeSingle(),
      supabase
        .from("business_catalog_items")
        .select("*")
        .eq("user_id", id)
        .order("created_at", { ascending: false }),
      supabase
        .from("worker_profiles")
        .select("*")
        .eq("user_id", id)
        .maybeSingle(),
      supabase
        .from("posts")
        .select("*")
        .eq("author_id", id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("comments")
        .select("*")
        .eq("author_id", id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("networks")
        .select("*")
        .eq("owner_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("teams")
        .select("*")
        .eq("owner_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("product_orders")
        .select("*")
        .eq("buyer_user_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("service_orders")
        .select("*")
        .eq("buyer_user_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("myself_items")
        .select("*")
        .eq("owner_id", id)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    return NextResponse.json({
      authUser: authRes?.user || null,
      profile: profile || null,
      settings: settings || null,
      privacySettings: privacySettings || null,
      adminRole: adminRole || null,
      businessProfile: businessProfile || null,
      businessCatalog: businessCatalog || [],
      workerProfile: workerProfile || null,
      posts: posts || [],
      comments: comments || [],
      networks: networks || [],
      teams: teams || [],
      productOrders: productOrders || [],
      serviceOrders: serviceOrders || [],
      myselfItems: myselfItems || [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to fetch user details",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const supabase = getAdminSupabase();
    const body = await req.json();

    // 1. Update Supabase Auth User (email, password, email_confirm, ban)
    if (body.auth && typeof body.auth === "object") {
      const authUpdate: {
        email?: string;
        email_confirm?: boolean;
        password?: string;
        ban_duration?: string;
      } = {};
      if (typeof body.auth.email === "string" && body.auth.email.trim()) {
        authUpdate.email = body.auth.email.trim().toLowerCase();
        authUpdate.email_confirm = true;
      }
      const newPassword =
        typeof body.auth.password === "string" ? body.auth.password : "";
      if (newPassword.length > 0) {
        if (newPassword.length < 6) {
          return NextResponse.json(
            { error: "New password must be at least 6 characters." },
            { status: 400 }
          );
        }
        authUpdate.password = newPassword;
      }
      if (typeof body.auth.ban === "boolean") {
        authUpdate.ban_duration = body.auth.ban ? "876000h" : "none";
      }

      if (Object.keys(authUpdate).length > 0) {
        const { error: authErr } = await supabase.auth.admin.updateUserById(
          id,
          authUpdate
        );
        if (authErr) {
          return NextResponse.json(
            { error: `Auth update failed: ${authErr.message}` },
            { status: 400 }
          );
        }
      }

      // Keep custom bcrypt password table synced with Auth password
      if (newPassword.length >= 6) {
        const { error: hashErr } = await saveUserPasswordHash(
          supabase,
          id,
          newPassword
        );
        if (hashErr) {
          return NextResponse.json(
            { error: `Password hash sync failed: ${hashErr}` },
            { status: 400 }
          );
        }
      }
    }

    // 2. Update profiles table
    if (body.profile && typeof body.profile === "object") {
      const cleanProfile: Record<string, unknown> = { ...body.profile };
      delete cleanProfile.id;
      delete cleanProfile.created_at;
      delete cleanProfile.updated_at;
      delete cleanProfile.search_vector;
      // Remove computed UI fields if accidentally included
      delete cleanProfile.email;
      delete cleanProfile.last_sign_in_at;
      delete cleanProfile.email_confirmed_at;
      delete cleanProfile.banned_until;
      delete cleanProfile.is_banned;
      delete cleanProfile.has_business;
      delete cleanProfile.business_name;
      delete cleanProfile.has_work;
      delete cleanProfile.work_profession;
      delete cleanProfile.admin_role;

      if (cleanProfile.username === "") {
        cleanProfile.username = null;
      }
      if (
        cleanProfile.account_type &&
        !VALID_ACCOUNT_TYPES.has(String(cleanProfile.account_type))
      ) {
        cleanProfile.account_type = "personal";
      }
      if (
        cleanProfile.verification_tier &&
        !VALID_VERIFICATION_TIERS.has(String(cleanProfile.verification_tier))
      ) {
        cleanProfile.verification_tier = "none";
      }

      const { error: profErr } = await supabase
        .from("profiles")
        .upsert({ id, ...cleanProfile }, { onConflict: "id" });

      if (profErr) {
        return NextResponse.json(
          { error: `Profile update failed: ${profErr.message}` },
          { status: 400 }
        );
      }
    }

    // 3. Update admin_roles
    if (typeof body.adminRole !== "undefined") {
      const nextRole = String(body.adminRole || "").trim();
      if (!nextRole || nextRole === "none") {
        await supabase.from("admin_roles").delete().eq("user_id", id);
      } else if (VALID_ADMIN_ROLES.has(nextRole)) {
        const { error: roleErr } = await supabase.from("admin_roles").upsert(
          {
            user_id: id,
            role: nextRole,
            granted_by: id,
            is_active: true,
          },
          { onConflict: "user_id" }
        );
        if (roleErr) {
          return NextResponse.json(
            { error: `Admin role update failed: ${roleErr.message}` },
            { status: 400 }
          );
        }
      }
    }

    // 4. Update user_settings
    if (body.settings && typeof body.settings === "object") {
      const cleanSettings: Record<string, unknown> = { ...body.settings };
      delete cleanSettings.user_id;
      delete cleanSettings.created_at;
      delete cleanSettings.updated_at;
      const { error: setErr } = await supabase
        .from("user_settings")
        .upsert({ user_id: id, ...cleanSettings }, { onConflict: "user_id" });
      if (setErr) {
        return NextResponse.json(
          { error: `Settings update failed: ${setErr.message}` },
          { status: 400 }
        );
      }
    }

    // 5. Update user_privacy_settings
    if (body.privacySettings && typeof body.privacySettings === "object") {
      const cleanPrivacy: Record<string, unknown> = { ...body.privacySettings };
      delete cleanPrivacy.user_id;
      delete cleanPrivacy.created_at;
      delete cleanPrivacy.updated_at;
      const { error: privErr } = await supabase
        .from("user_privacy_settings")
        .upsert({ user_id: id, ...cleanPrivacy }, { onConflict: "user_id" });
      if (privErr) {
        return NextResponse.json(
          { error: `Privacy settings update failed: ${privErr.message}` },
          { status: 400 }
        );
      }
    }

    // 6. Upsert or delete business_profiles
    if (body.deleteBusinessProfile === true) {
      await supabase.from("business_catalog_items").delete().eq("user_id", id);
      await supabase.from("business_profiles").delete().eq("user_id", id);
    } else if (body.businessProfile && typeof body.businessProfile === "object") {
      const cleanBiz: Record<string, unknown> = { ...body.businessProfile };
      delete cleanBiz.user_id;
      delete cleanBiz.created_at;
      delete cleanBiz.updated_at;
      const { error: bizErr } = await supabase
        .from("business_profiles")
        .upsert({ user_id: id, ...cleanBiz }, { onConflict: "user_id" });
      if (bizErr) {
        return NextResponse.json(
          { error: `Business profile update failed: ${bizErr.message}` },
          { status: 400 }
        );
      }
    }

    // 7. Upsert or delete worker_profiles
    if (body.deleteWorkerProfile === true) {
      await supabase.from("worker_profiles").delete().eq("user_id", id);
    } else if (body.workerProfile && typeof body.workerProfile === "object") {
      const cleanWork: Record<string, unknown> = { ...body.workerProfile };
      delete cleanWork.user_id;
      delete cleanWork.created_at;
      delete cleanWork.updated_at;
      const { error: workErr } = await supabase
        .from("worker_profiles")
        .upsert({ user_id: id, ...cleanWork }, { onConflict: "user_id" });
      if (workErr) {
        return NextResponse.json(
          { error: `Work profile update failed: ${workErr.message}` },
          { status: 400 }
        );
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update user" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const result = await purgeUserAccountCompletely(id);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to delete full account",
      },
      { status: 500 }
    );
  }
}
