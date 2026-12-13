import type { Metadata, Viewport } from "next";
import "./globals.css";
import ServiceWorkerRegistration from "@/components/service-worker-registration";
import DeferredStylesheet from "@/components/deferred-stylesheet";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

const siteUrl = (
  process.env.NEXT_PUBLIC_APP_URL || "https://infinity-haisuperhero.vercel.app"
).replace(/\/$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Infinity — Social Media Company",
    template: "%s | Infinity",
  },
  description:
    "Infinity is a social media company connecting people, creators, businesses, and students through communities, services, and marketplaces.",
  applicationName: "Infinity",
  keywords: ["infinity", "social media", "community", "creators", "business", "students"],
  authors: [{ name: "Infinity" }],
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteUrl,
    siteName: "Infinity",
    title: "Infinity — Social Media Company",
    description:
      "A social media company connecting people, creators, businesses, and students through communities, services, and marketplaces.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Infinity — Social Media Company",
    description:
      "A social media company connecting people, creators, businesses, and students through communities, services, and marketplaces.",
  },
  category: "social",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const buildId = process.env.NEXT_PUBLIC_BUILD_ID;
  const legacyMarkupUrl = buildId
    ? `/legacy-markup.html?v=${encodeURIComponent(buildId)}`
    : "/legacy-markup.html";
  const legacyScriptUrl = buildId
    ? `/legacy.js?v=${encodeURIComponent(buildId)}`
    : "/legacy.js";
  return (
    <html lang="en">
      <head>
        {/* FontAwesome icons load deferred (print-media trick) so the CDN
            stylesheet no longer blocks first paint; DeferredStylesheet (a
            client component) flips it to screen media on mount. A server
            component cannot do that swap — React drops onLoad handlers
            during SSR. Preconnect keeps the late fetch cheap. */}
        <link
          rel="preconnect"
          href="https://cdnjs.cloudflare.com"
          crossOrigin="anonymous"
        />
        <DeferredStylesheet
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css"
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
        />
        <noscript>
          <link
            rel="stylesheet"
            href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css"
          />
        </noscript>

        {/* The legacy SPA markup + script are the bulk of first paint; preload
            both in parallel from the initial HTML instead of fetching them
            sequentially after hydration. Both URLs are build-versioned and
            immutably cached (see next.config.mjs). */}
        <link rel="preload" href={legacyMarkupUrl} as="fetch" crossOrigin="anonymous" />
        <link rel="preload" href={legacyScriptUrl} as="script" crossOrigin="anonymous" />

        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />

        {/* eslint-disable-next-line @next/next/no-page-custom-font -- root layout is the App Router equivalent of _document; fonts must load on every page */}
        <link
          href="https://fonts.googleapis.com/css2?family=Michroma&family=Orbitron:wght@800;900&family=Rajdhani:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>

      <body>
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
