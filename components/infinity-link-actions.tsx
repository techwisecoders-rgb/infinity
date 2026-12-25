"use client";

import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";

interface InfinityLinkActionsProps {
  username: string;
  displayName: string;
}

export function InfinityLinkActions({ username, displayName }: InfinityLinkActionsProps) {
  const [copied, setCopied] = useState(false);

  function getShareUrl() {
    if (typeof window === "undefined") return `/${username}`;
    return `${window.location.origin}/${encodeURIComponent(username)}`;
  }

  async function handleCopy() {
    const url = getShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  async function handleShare() {
    const url = getShareUrl();
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${displayName} on Infinity`,
          text: `Check out ${displayName} (∞${username}) on Infinity`,
          url,
        });
        return;
      } catch {
        // User cancelled or share failed — fall through to copy
      }
    }
    await handleCopy();
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", width: "100%" }}>
      <button
        type="button"
        onClick={handleCopy}
        style={{
          minHeight: "40px",
          borderRadius: "8px",
          border: "1px solid rgba(0, 240, 255, 0.45)",
          background: copied ? "rgba(37, 211, 102, 0.16)" : "rgba(0, 240, 255, 0.1)",
          color: copied ? "#86efac" : "#a5f3fc",
          fontWeight: 700,
          fontSize: "0.86rem",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "7px",
          cursor: "pointer",
        }}
      >
        {copied ? <Check size={16} /> : <Copy size={16} />}
        <span>{copied ? "Link Copied!" : "Copy Infinity Link"}</span>
      </button>

      <button
        type="button"
        onClick={handleShare}
        style={{
          minHeight: "40px",
          borderRadius: "8px",
          border: "1px solid rgba(255, 255, 255, 0.16)",
          background: "rgba(255, 255, 255, 0.06)",
          color: "#f1f5f9",
          fontWeight: 700,
          fontSize: "0.86rem",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "7px",
          cursor: "pointer",
        }}
      >
        <Share2 size={16} />
        <span>Share Profile</span>
      </button>
    </div>
  );
}
