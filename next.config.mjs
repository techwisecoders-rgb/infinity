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

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: path.resolve(__dirname),
  env: {
    NEXT_PUBLIC_BUILD_ID: buildId,
  },
  generateBuildId: async () => buildId,
  async headers() {
    return [
      {
        source: "/legacy.js",
        headers: noCacheHeaders,
      },
      {
        source: "/company.html",
        headers: noCacheHeaders,
      },
      {
        source: "/sw.js",
        headers: noCacheHeaders,
      },
      {
        source: "/api/version",
        headers: noCacheHeaders,
      },
      {
        source: "/",
        headers: noCacheHeaders,
      },
      {
        source: "/login",
        headers: noCacheHeaders,
      },
      {
        source: "/build-network",
        headers: noCacheHeaders,
      },
    ];
  },
};

export default nextConfig;
