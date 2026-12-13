"use client";

import { useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import InfinityLoopLoader from "@/components/infinity-loop-loader";

// The word editor is only needed when composing/editing a post. Lazy-load it
// so its code (and CSS) stays out of the initial home-page bundle.
const WordEditorOverlay = dynamic(
  () => import("@/components/word-editor-overlay"),
  { ssr: false },
);

/**
 * Mounts the original single-page Infinity interface after hydration.
 * The legacy application uses inline onclick attributes and direct DOM updates,
 * so it is intentionally mounted as one isolated legacy DOM subtree.
 *
 * Performance: the ~586 KB legacy markup used to be a JS string import, which
 * put it inside the home page chunk (~610 KB) that every visitor had to
 * download and parse. It is now served as a static, build-versioned,
 * immutably-cached asset (/legacy-markup.html?v=<buildId>) and injected with
 * the exact same innerHTML semantics. The old string module remains only as
 * an on-demand fallback chunk if that fetch ever fails.
 */
export default function InfinityLegacyApp() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let cancelled = false;

    const mountLegacyApp = async () => {
      if (!root.dataset.legacyMounted) {
        try {
          const buildId = process.env.NEXT_PUBLIC_BUILD_ID;
          const markupUrl = buildId
            ? `/legacy-markup.html?v=${encodeURIComponent(buildId)}`
            : "/legacy-markup.html";
          const res = await fetch(markupUrl, { cache: "force-cache" });
          if (!res.ok) throw new Error(`legacy markup failed: ${res.status}`);
          const html = await res.text();
          if (cancelled) return;
          root.innerHTML = html;
        } catch {
          const { LEGACY_MARKUP } = await import("@/components/legacy-markup");
          if (cancelled) return;
          root.innerHTML = LEGACY_MARKUP;
        }
        root.dataset.legacyMounted = "true";
      }

      if (cancelled) return;

      const scriptId = "infinity-legacy-script";
      if (!document.getElementById(scriptId)) {
        const buildId = process.env.NEXT_PUBLIC_BUILD_ID;
        const script = document.createElement("script");
        script.id = scriptId;
        script.src = buildId
          ? `/legacy.js?v=${encodeURIComponent(buildId)}`
          : "/legacy.js";
        script.async = false;
        script.onerror = () => {
          console.error("Infinity interaction script failed to load from /legacy.js");
        };
        document.body.appendChild(script);
      } else {
        // Script already loaded (soft-navigation remount): re-run the legacy
        // auth sync so logged-in state is re-applied to the freshly injected
        // markup instead of leaving the home page in its logged-out default.
        const syncAuthProfile = (
          window as unknown as { __infinitySyncAuthProfile?: () => void }
        ).__infinitySyncAuthProfile;
        syncAuthProfile?.();
      }
    };

    void mountLegacyApp();

    return () => {
      cancelled = true;
      // Keep the injected legacy DOM and script alive across React Strict Mode's
      // development effect cleanup/re-run. The page is a single-page legacy app.
    };
  }, []);

  return (
    <>
      <InfinityLoopLoader />
      <div id="infinity-app-root" ref={rootRef} style={{ display: "contents" }} />
      <WordEditorOverlay />
    </>
  );
}
