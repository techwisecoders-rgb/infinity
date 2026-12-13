import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Public health probe: reports only healthy/degraded. DB error messages,
// environment names and auth state are operational details that must not be
// disclosed to unauthenticated callers (they aid reconnaissance). Detailed
// checks require a signed-in session.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  let dbStatus = "disconnected";
  let dbError: string | null = null;

  try {
    const { error } = await supabase.from("profiles").select("id").limit(1);
    if (!error) {
      dbStatus = "connected";
    } else {
      dbStatus = "error";
      dbError = error.message;
    }
  } catch (e) {
    dbStatus = "error";
    dbError = e instanceof Error ? e.message : "Unknown error";
  }

  const healthy = dbStatus === "connected";

  const health: Record<string, unknown> = {
    status: healthy ? "healthy" : "degraded",
    timestamp: new Date().toISOString(),
  };

  if (user) {
    // Authenticated diagnostics only.
    let authStatus = "unknown";
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      authStatus = session ? "authenticated" : "unauthenticated";
    } catch {
      authStatus = "error";
    }

    const storageConfigured = !!(
      process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET_NAME
    );

    health.version = process.env.npm_package_version || "1.0.0";
    health.environment = process.env.NODE_ENV || "development";
    health.checks = {
      database: { status: dbStatus, error: dbError },
      auth: { status: authStatus },
      storage: { status: storageConfigured ? "configured" : "not_configured" },
    };
  }

  return NextResponse.json(health, { status: healthy ? 200 : 503 });
}