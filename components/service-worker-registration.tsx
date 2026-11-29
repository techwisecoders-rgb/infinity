"use client";

import { useEffect } from "react";

const CLIENT_BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || "";
const RELOAD_STORAGE_KEY = "infinity_reloaded_build";
const MIN_CHECK_INTERVAL_MS = 30_000;

export default function ServiceWorkerRegistration() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((registration) => {
          registration.update().catch(() => {});
        })
        .catch((error: unknown) => {
          console.warn("Infinity service worker registration failed:", error);
        });
    }

    if (!CLIENT_BUILD_ID || CLIENT_BUILD_ID === "dev") return;

    let lastCheckedAt = 0;
    let checking = false;

    const checkForUpdate = async (force = false) => {
      const now = Date.now();
      if (checking) return;
      if (!force && now - lastCheckedAt < MIN_CHECK_INTERVAL_MS) return;

      checking = true;
      lastCheckedAt = now;

      try {
        const res = await fetch(`/api/version?t=${now}`, {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });
        if (!res.ok) return;

        const data = (await res.json()) as { buildId?: string };
        const serverBuildId = data?.buildId;

        if (
          serverBuildId &&
          serverBuildId !== "dev" &&
          serverBuildId !== CLIENT_BUILD_ID
        ) {
          const alreadyReloadedFor = sessionStorage.getItem(RELOAD_STORAGE_KEY);
          if (alreadyReloadedFor !== serverBuildId) {
            sessionStorage.setItem(RELOAD_STORAGE_KEY, serverBuildId);
            window.location.reload();
          }
        }
      } catch {
        // Ignore transient network errors when checking for a newer deployment.
      } finally {
        checking = false;
      }
    };

    void checkForUpdate(true);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    };

    const handleFocus = () => {
      void checkForUpdate();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, []);

  return null;
}
