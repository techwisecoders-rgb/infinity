"use client";

import { useEffect, useRef } from "react";

/**
 * Deferred stylesheet loader.
 *
 * Emits the stylesheet with media="print" so it does not block first paint,
 * then flips it to media="all" on mount so the rules apply on screen.
 *
 * This must be a Client Component: a Server Component cannot attach an
 * `onLoad` handler — React would drop it during SSR and the stylesheet
 * would stay print-only forever (icons never appearing on screen).
 */
export default function DeferredStylesheet({
  href,
  crossOrigin,
  referrerPolicy,
}: {
  href: string;
  crossOrigin?: "anonymous" | "use-credentials";
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
}) {
  const ref = useRef<HTMLLinkElement>(null);

  useEffect(() => {
    const link = ref.current;
    if (link) link.media = "all";
  }, []);

  return (
    <link
      ref={ref}
      rel="stylesheet"
      href={href}
      media="print"
      crossOrigin={crossOrigin}
      referrerPolicy={referrerPolicy}
    />
  );
}
