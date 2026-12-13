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
  },
  outputFileTracingRoot: path.resolve(__dirname),
  env: {
    NEXT_PUBLIC_BUILD_ID: buildId,
  },
  generateBuildId: async () => buildId,
  async headers() {
    return [
      {
        source: "/legacy.js",
        headers: immutableHeaders,
      },
      {
        source: "/legacy-markup.html",
        headers: immutableHeaders,
      },
      {
        source: "/sw.js",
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
