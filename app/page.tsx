import InfinityLegacyApp from "@/components/infinity-legacy-app";

/**
 * The legacy markup is a versioned, immutably-cached static asset. Preload
 * it from the HTML so it downloads in parallel with the JS bundle instead
 * of waiting for hydration + the client fetch.
 */
export default function HomePage() {
  const buildId = process.env.NEXT_PUBLIC_BUILD_ID || "";
  const markupHref = buildId
    ? `/legacy-markup.html?v=${encodeURIComponent(buildId)}`
    : "/legacy-markup.html";

  return (
    <>
      <link rel="preload" as="fetch" href={markupHref} crossOrigin="anonymous" />
      <InfinityLegacyApp />
    </>
  );
}
