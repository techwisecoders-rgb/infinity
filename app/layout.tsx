import type { Metadata, Viewport } from "next";
import "./globals.css";
import ServiceWorkerRegistration from "@/components/service-worker-registration";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  title: "Social Media Company",
  description:
    "SOCIAL MEDIA COMPANY",
  applicationName: "Infinity",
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
        <link
          rel="preconnect"
          href="https://cdnjs.cloudflare.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.2/css/all.min.css"
          crossOrigin="anonymous"
          referrerPolicy="no-referrer"
        />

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
