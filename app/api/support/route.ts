import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureNetworksSchema, isMissingSchemaError } from "@/lib/supabase/ensure-networks-schema";
import { v4 as uuidv4 } from "uuid";

function normalizeTargetKey(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase().slice(0, 160);
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const admin = createAdminClient();
  let { data: allRows, error } = await admin
    .from("target_supporters")
    .select("target_key, user_id");

  if (isMissingSchemaError(error) && (await ensureNetworksSchema())) {
    ({ data: allRows, error } = await admin
      .from("target_supporters")
      .select("target_key, user_id"));
  }

  if (error) {
    return NextResponse.json(
      { success: false, error: { code: "DATABASE_ERROR", message: error.message } },
      { status: 500 }
    );
  }

  const counts: Record<string, number> = {};
  const supportedTargets: string[] = [];
  const uid = !authError && user ? user.id : null;

  for (const row of allRows ?? []) {
    const key = String(row.target_key || "");
    if (!key) continue;
    counts[key] = (counts[key] || 0) + 1;
    if (uid && row.user_id === uid) {
      supportedTargets.push(key);
    }
  }

  if (uid) {
    try {
      const [{ data: fRows }, { data: nsRows }] = await Promise.all([
        admin.from("follows").select("following_id").eq("follower_id", uid),
        admin.from("network_supporters").select("network_id").eq("user_id", uid),
      ]);
      const followedIds = new Set((fRows || []).map((r: any) => String(r.following_id || "")).filter(Boolean));
      const supNetIds = (nsRows || []).map((r: any) => String(r.network_id || "")).filter(Boolean);
      if (supNetIds.length > 0) {
        const { data: nets } = await admin.from("networks").select("owner_id, name, username").in("id", supNetIds);
        for (const n of nets || []) {
          if (n?.owner_id) followedIds.add(String(n.owner_id));
          if (n?.name) supportedTargets.push(String(n.name).trim().toLowerCase());
          if (n?.username) supportedTargets.push(String(n.username).replace(/^(?:♾️|♾|∞|@)+/u, "").trim().toLowerCase());
        }
      }
      if (followedIds.size > 0) {
        const { data: fProfs } = await admin.from("profiles").select("display_name, username").in("id", Array.from(followedIds));
        for (const fp of fProfs || []) {
          if (fp?.display_name) supportedTargets.push(String(fp.display_name).trim().toLowerCase());
          if (fp?.username) supportedTargets.push(String(fp.username).replace(/^(?:♾️|♾|∞|@)+/u, "").trim().toLowerCase());
        }
      }
    } catch {}
  }

  const uniqueTargets = Array.from(new Set(supportedTargets.map((t) => String(t).trim().toLowerCase()).filter(Boolean)));
  const supportedAuthorIds: string[] = [];
  if (uid) {
    try {
      const [{ data: fRows2 }, { data: nsRows2 }] = await Promise.all([
        admin.from("follows").select("following_id").eq("follower_id", uid),
        admin.from("network_supporters").select("network_id").eq("user_id", uid),
      ]);
      const idSet = new Set<string>((fRows2 || []).map((r: any) => String(r.following_id || "")).filter(Boolean));
      const netIds = (nsRows2 || []).map((r: any) => String(r.network_id || "")).filter(Boolean);
      if (netIds.length > 0) {
        const { data: nets2 } = await admin.from("networks").select("owner_id").in("id", netIds);
        for (const n of nets2 || []) {
          if (n?.owner_id) idSet.add(String(n.owner_id));
        }
      }
      supportedAuthorIds.push(...Array.from(idSet));
    } catch {}
  }

  return NextResponse.json({
    success: true,
    data: {
      supported_targets: uniqueTargets,
      supported_author_ids: supportedAuthorIds,
      counts,
    },
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { success: false, error: { code: "UNAUTHORIZED", message: "Authentication required" } },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const effectiveUserId = user.id;
  const rawAuthorId = String(body?.author_id ?? "").trim();
  const targetAuthorId = UUID_REGEX.test(rawAuthorId) ? rawAuthorId : "";
  if (targetAuthorId && targetAuthorId === effectiveUserId) {
    return NextResponse.json(
      { success: false, error: { code: "FORBIDDEN", message: "You cannot support your own account." } },
      { status: 400 }
    );
  }
  const targetKey = normalizeTargetKey(body?.target_key);
  if (!targetKey) {
    return NextResponse.json(
      { success: false, error: { code: "VALIDATION_ERROR", message: "target_key is required" } },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  let { data: existing, error: exErr } = await admin
    .from("target_supporters")
    .select("id")
    .eq("target_key", targetKey)
    .eq("user_id", effectiveUserId)
    .maybeSingle();

  if (isMissingSchemaError(exErr) && (await ensureNetworksSchema())) {
    ({ data: existing, error: exErr } = await admin
      .from("target_supporters")
      .select("id")
      .eq("target_key", targetKey)
      .eq("user_id", effectiveUserId)
      .maybeSingle());
  }

  let supported = false;
  if (existing) {
    const { error: delError } = await admin
      .from("target_supporters")
      .delete()
      .eq("id", existing.id);
    if (delError) {
      return NextResponse.json(
        { success: false, error: { code: "DATABASE_ERROR", message: delError.message } },
        { status: 500 }
      );
    }
    supported = false;
  } else {
    const { error: insError } = await admin
      .from("target_supporters")
      .insert({
        id: uuidv4(),
        target_key: targetKey,
        user_id: effectiveUserId,
        user_email: user.email || null,
      });
    if (insError) {
      const msg = String(insError.message || "");
      const isDuplicate = insError.code === "23505" || msg.includes("duplicate key");
      if (!isDuplicate) {
        return NextResponse.json(
          { success: false, error: { code: "DATABASE_ERROR", message: insError.message } },
          { status: 500 }
        );
      }
    }
    supported = true;
  }

  const { count } = await admin
    .from("target_supporters")
    .select("id", { count: "exact", head: true })
    .eq("target_key", targetKey);

  const supportersCount = count ?? 0;
  if (targetAuthorId && targetAuthorId !== effectiveUserId) {
    try {
      if (supported) {
        await admin.from("follows").upsert(
          { follower_id: effectiveUserId, following_id: targetAuthorId },
          { onConflict: "follower_id,following_id" }
        );
      } else {
        await admin
          .from("follows")
          .delete()
          .eq("follower_id", effectiveUserId)
          .eq("following_id", targetAuthorId);
      }
      await admin
        .from("profiles")
        .update({ follower_count: supportersCount })
        .eq("id", targetAuthorId);

      // Also sync owner's official channel(s) in network_supporters & networks.supporters_count
      const { data: ownerNets } = await admin
        .from("networks")
        .select("id")
        .eq("owner_id", targetAuthorId);
      if (Array.isArray(ownerNets)) {
        for (const net of ownerNets) {
          if (!net?.id) continue;
          if (supported) {
            const { data: exNetSup } = await admin
              .from("network_supporters")
              .select("id")
              .eq("network_id", net.id)
              .eq("user_id", effectiveUserId)
              .maybeSingle();
            if (!exNetSup) {
              await admin.from("network_supporters").insert({
                id: uuidv4(),
                network_id: net.id,
                user_id: effectiveUserId,
                user_email: user.email || null,
              });
            }
          } else {
            await admin
              .from("network_supporters")
              .delete()
              .eq("network_id", net.id)
              .eq("user_id", effectiveUserId);
          }
          const { count: netCount } = await admin
            .from("network_supporters")
            .select("id", { count: "exact", head: true })
            .eq("network_id", net.id);
          await admin
            .from("networks")
            .update({ supporters_count: netCount ?? 0 })
            .eq("id", net.id);
        }
      }
    } catch {}
  }

  return NextResponse.json({
    success: true,
    data: {
      target_key: targetKey,
      supported,
      supporters_count: supportersCount,
    },
  });
}
