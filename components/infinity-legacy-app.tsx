"use client";

import { useEffect, useRef } from "react";
import { LEGACY_MARKUP } from "@/components/legacy-markup";
import WordEditorOverlay from "@/components/word-editor-overlay";

export interface InitialProfileEntity {
  id: string;
  owner_id?: string;
  username: string;
  display_name: string;
  account_type: string;
  avatar_url?: string | null;
  bio?: string | null;
}

interface InfinityLegacyAppProps {
  initialProfile?: InitialProfileEntity | null;
  initialPostId?: string | null;
}

/**
 * Mounts the original single-page Infinity interface after hydration.
 * - When `initialProfile` is provided (via /<username>), immediately opens that
 *   account in the native read-only profile viewer without a splash screen.
 * - When `initialPostId` is provided (via /<post_id>), immediately opens that
 *   post directly in the native Comments page overlay without a splash screen.
 */
export default function InfinityLegacyApp({
  initialProfile = null,
  initialPostId = null,
}: InfinityLegacyAppProps) {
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
    }
  }, []);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;

    // A) Direct Post Comments link (/<post_id>)
    if (initialPostId) {
      w.__INFINITY_INITIAL_POST_ID__ = initialPostId;
      w.__INFINITY_INITIAL_POST_OPENING__ = true;

      let cancelled = false;
      let attempts = 0;
      const maxAttempts = 750; // ~12s at 16ms

      const tryOpenPost = () => {
        if (cancelled) return;
        attempts += 1;

        const openPostById = w.openPostCommentsById as
          | ((id: string) => Promise<void> | void)
          | undefined;

        if (typeof openPostById === "function") {
          if (w.__INFINITY_INITIAL_POST_OPENED__ !== initialPostId) {
            w.__INFINITY_INITIAL_POST_OPENED__ = initialPostId;
            Promise.resolve()
              .then(() => openPostById(initialPostId))
              .catch((err) => {
                console.error("Failed to open Infinity post link:", err);
              })
              .finally(() => {
                window.setTimeout(() => {
                  w.__INFINITY_INITIAL_POST_OPENING__ = false;
                }, 0);
              });
          } else {
            w.__INFINITY_INITIAL_POST_OPENING__ = false;
          }
          return;
        }

        if (attempts < maxAttempts) {
          window.setTimeout(tryOpenPost, 16);
        } else {
          w.__INFINITY_INITIAL_POST_OPENING__ = false;
        }
      };

      tryOpenPost();
      return () => {
        cancelled = true;
      };
    }

    // B) Direct Profile link (/<username>)
    if (!initialProfile || !initialProfile.id) {
      return;
    }

    // If the user explicitly refreshed/reloaded /<username>, return to Home feed (/)
    try {
      const navEntries = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
      const isReload = navEntries?.[0]?.type === "reload";
      if (isReload) {
        w.__INFINITY_INITIAL_PROFILE_OPENING__ = false;
        w.__INFINITY_INITIAL_PROFILE__ = null;
        try { localStorage.setItem("infinityActivePageView", "home"); } catch {}
        window.history.replaceState(null, "", "/");
        return;
      }
    } catch {}

    w.__INFINITY_INITIAL_PROFILE__ = initialProfile;
    w.__INFINITY_INITIAL_PROFILE_OPENING__ = true;

    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 750; // ~12s at 16ms

    const tryOpenProfile = () => {
      if (cancelled) return;
      attempts += 1;

      const openEntity = w.openProfileFromAccountEntity as
        | ((entity: InitialProfileEntity) => void)
        | undefined;
      const accountType = String(initialProfile.account_type || "personal").toLowerCase();
      const targetReady =
        accountType === "creator"
          ? typeof w.openReadOnlyWorkerProfile === "function"
          : accountType === "student"
          ? typeof w.openReadOnlyStudentProfile === "function"
          : typeof w.openAuthorProfileFromPost === "function";

      if (typeof openEntity === "function" && targetReady) {
        if (w.__INFINITY_INITIAL_PROFILE_OPENED__ !== initialProfile.id) {
          w.__INFINITY_INITIAL_PROFILE_OPENED__ = initialProfile.id;
          try {
            openEntity(initialProfile);
          } catch (err) {
            console.error("Failed to open Infinity link profile:", err);
          } finally {
            window.setTimeout(() => {
              w.__INFINITY_INITIAL_PROFILE_OPENING__ = false;
            }, 0);
          }
        } else {
          w.__INFINITY_INITIAL_PROFILE_OPENING__ = false;
        }
        return;
      }

      if (attempts < maxAttempts) {
        window.setTimeout(tryOpenProfile, 16);
      } else {
        w.__INFINITY_INITIAL_PROFILE_OPENING__ = false;
      }
    };

    tryOpenProfile();

    return () => {
      cancelled = true;
    };
  }, [initialProfile, initialPostId]);

  return (
    <>
      <div id="infinity-app-root" ref={rootRef} style={{ display: "contents" }} />
      <WordEditorOverlay />
    </>
  );
}
