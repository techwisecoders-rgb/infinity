import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

function applyAdminNoCacheHeaders(response: NextResponse) {
  response.headers.set(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate",
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}

/**
 * Performance notes:
 * - The matcher only runs this proxy for page routes. API routes, static
 *   assets, /legacy.js and images never pay the proxy cost.
 * - Anonymous page requests skip Supabase entirely. Only requests carrying
 *   an auth cookie trigger a local session check (getSession reads the
 *   cookie and only hits the network when the access token needs refresh).
 *   The previous implementation called supabase.auth.getUser() — a network
 *   round trip to Supabase Auth — on EVERY request and discarded the result.
 *   Real authorization is still enforced by getUser() inside each API route.
 * - Normal pages no longer get forced `no-store` headers here; caching is
 *   controlled per-path in next.config.mjs. Only the admin dashboard keeps
 *   no-store.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Keep standalone Admin Dashboard & API isolated from regular user sessions.
  if (pathname.startsWith("/api/admin")) {
    return NextResponse.next({ request });
  }
  if (pathname.startsWith("/admin")) {
    return applyAdminNoCacheHeaders(NextResponse.next({ request }));
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Keep public pages available during initial setup if Supabase is not configured.
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next({ request });
  }

  const hasAuthCookie = request.cookies
    .getAll()
    .some((cookie) => cookie.name.includes("-auth-token"));
  if (!hasAuthCookie) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // Local cookie read; refreshes the session only when the access token has
  // expired. No per-request network validation. Fail open: a slow session
  // refresh must never hang a page load.
  try {
    await supabase.auth.getSession();
  } catch {}
  return response;
}

export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp|js|css|html|txt|ico|woff2?|ttf)$|public/).*)",
  ],
};
