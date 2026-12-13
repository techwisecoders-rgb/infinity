"use client";

import { useEffect, useRef } from "react";
import { LEGACY_MARKUP } from "@/components/legacy-markup";
import WordEditorOverlay from "@/components/word-editor-overlay";
import InfinityLoopLoader from "@/components/infinity-loop-loader";

/**
 * Mounts the original single-page Infinity interface after hydration.
 * The legacy application uses inline onclick attributes and direct DOM updates,
 * so it is intentionally mounted as one isolated legacy DOM subtree.
 */
export default function InfinityLegacyApp() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    if (!root.dataset.legacyMounted) {
      root.innerHTML = LEGACY_MARKUP;
      root.dataset.legacyMounted = "true";
    }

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

    return () => {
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
