import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const buildId =
  process.env.NEXT_PUBLIC_BUILD_ID ||
  process.env.GITHUB_SHA ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.SOURCE_VERSION ||
  String(Date.now());

const noCacheHeaders = [
  {
    key: "Cache-Control",
    value: "no-store, no-cache, must-revalidate, proxy-revalidate",
  },
  {
    key: "Pragma",
    value: "no-cache",
  },
  {
    key: "Expires",
    value: "0",
  },
];

/**
 * /legacy.js and /legacy-markup.html are always requested with
 * ?v=<buildId>, so a given URL never changes content. They can therefore be
 * cached immutably forever — previously they were served no-store and the
 * browser re-downloaded ~836 KB of JS + ~586 KB of markup on every visit.
 */
const immutableHeaders = [
  {
    key: "Cache-Control",
    value: "public, max-age=31536000, immutable",
  },
];

/** HTML shells: always revalidate, but allow cheap ETag/304 responses. */
const revalidateHeaders = [
  {
    key: "Cache-Control",
    value: "public, max-age=0, must-revalidate",
  },
];

/**
 * Baseline security headers, including an enforcing Content-Security-Policy.
 *
 * The policy is intentionally permissive where the legacy single-file app
 * needs it: inline event handlers (`'unsafe-inline'` in script-src) and
 * inline styles are allowed, images/media/connect may load from any https
 * origin (user-supplied media URLs), and websockets are permitted for
 * Supabase Realtime. The protections that DO bite: default-src 'self',
 * object-src 'none' (no plugins), base-uri 'self' (no <base> hijack),
 * form-action 'self', and frame-ancestors 'self' (no clickjacking embeds).
 * Tighten further only after the legacy markup's inline handlers are
 * migrated to addEventListener.
 */
const isDev = process.env.NODE_ENV !== "production";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  ...(isDev
    ? []
    : [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]),
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Next.js dev mode (webpack HMR / React Fast Refresh) requires 'unsafe-eval'
      // to hydrate and execute client bundles on localhost.
      isDev ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
      "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob: https:",
      isDev ? "connect-src 'self' http: https: ws: wss:" : "connect-src 'self' https: wss:",
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join("; "),
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  // Client-side router cache: soft navigations between pages (home <-> login
  // <-> account pages) reuse the previous RSC payload for a short window
  // instead of re-requesting it on every visit.
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
    // Tree-shake barrel imports (lucide-react etc.) so pages only ship the
    // icons/components they actually use.
    optimizePackageImports: ["lucide-react"],
  },
  outputFileTracingRoot: path.resolve(__dirname),
  env: {
    NEXT_PUBLIC_BUILD_ID: buildId,
  },
  generateBuildId: async () => buildId,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        source: "/legacy.js",
        headers: isDev ? noCacheHeaders : immutableHeaders,
      },
      {
        source: "/legacy-markup.html",
        headers: isDev ? noCacheHeaders : immutableHeaders,
      },
      {
        source: "/sw.js",
        headers: revalidateHeaders,
      },
      {
        // Static offline fallback page. It is requested WITHOUT a version
        // query (the service worker hardcodes "/company.html"), so it must
        // NOT be immutablecached — a future edit would never reach users.
        // Revalidate cheaply via ETag/304 instead; the service worker's own
        // cache still serves it offline.
        source: "/company.html",
        headers: revalidateHeaders,
      },
      {
        source: "/api/version",
        headers: noCacheHeaders,
      },
      {
        source: "/",
        headers: revalidateHeaders,
      },
      {
        source: "/login",
        headers: revalidateHeaders,
      },
      {
        source: "/build-network",
        headers: revalidateHeaders,
      },
    ];
  },
};

export default nextConfig;
