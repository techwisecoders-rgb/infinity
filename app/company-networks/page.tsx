"use client";
"use client";
import MobileFooter from "@/components/mobile-footer";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Download,
  Heart,
  Image as ImageIcon,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Repeat2,
  Search,
  Send,
} from "lucide-react";

interface NetworkItem {
  id: string;
  owner_id?: string | null;
  name?: string | null;
  username?: string | null;
  account_type?: string | null;
  image_url?: string | null;
  supporters_count?: number | null;
}

function formatHandle(raw?: string | null): string {
  const cleaned = String(raw ?? "")
    .trim()
    .replace(/^(?:♾️|♾|∞|@)+/u, "");
  return cleaned ? `∞${cleaned}` : "∞company";
}

export default function CompanyNetworksPage() {
  const [accounts, setAccounts] = useState<NetworkItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        setError("");
        const res = await fetch("/api/networks?all=true&account_type=company", {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || "Could not load company networks.");
        }
        const rows = Array.isArray(json.data) ? (json.data as NetworkItem[]) : [];
        const onlyCompanies = rows.filter(
          (row) => String(row.account_type || "").trim().toLowerCase() === "company",
        );
        if (!cancelled) setAccounts(onlyCompanies);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load company networks.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^(?:♾️|♾|∞|@)+/u, "");
    if (!q) return accounts;
    return accounts.filter((acc) => {
      const name = String(acc.name || "").toLowerCase();
      const handle = String(acc.username || "").toLowerCase();
      return name.includes(q) || handle.includes(q);
    });
  }, [accounts, query]);

  const iconBtnStyle = {
    background: "transparent",
    border: "none",
    color: "#e2e8f0",
    padding: "4px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  } as const;

  return (
    <div
      style={{
        minHeight: "100svh",
        width: "100%",
        background: "#000000",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <main
        style={{
          minHeight: "100svh",
          width: "min(430px, 100%)",
          margin: "0 auto",
          background: "#05070a",
          color: "#e9edef",
          fontFamily: "'Segoe UI', Roboto, sans-serif",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 0 28px rgba(0, 0, 0, 0.75)",
        }}
      >
        {/* STICKY HEADER & SEARCH BAR */}
        <div
          style={{
            position: "sticky",
            top: 0,
            zIndex: 10,
            background: "#0d0f12",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            padding: "10px 12px 8px",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <button
              type="button"
              onClick={() => window.location.assign("/company")}
              aria-label="Back to Infinity Company"
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "50%",
                border: "1px solid rgba(0, 240, 255, 0.28)",
                background: "#12151a",
                color: "#e9edef",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <ArrowLeft size={18} />
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flex: 1, minWidth: 0 }}>
              <span aria-hidden="true" style={{ fontSize: "1.25rem", lineHeight: 1 }}>💫</span>
              <h1
                style={{
                  margin: 0,
                  fontFamily: "Aldrich, 'Orbitron', sans-serif",
                  fontSize: "1rem",
                  fontWeight: 900,
                  color: "#00f0ff",
                  letterSpacing: "0.8px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                COMPANY NETWORKS
              </h1>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              background: "#1c1f24",
              border: "1px solid #2d323a",
              borderRadius: "22px",
              padding: "0 14px",
              height: "40px",
            }}
          >
            <Search size={16} color="#8696a0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ∞username..."
              autoComplete="off"
              spellCheck={false}
              style={{
                flex: 1,
                background: "transparent",
                border: "none",
                outline: "none",
                color: "#e9edef",
                fontSize: "0.95rem",
              }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", padding: "0 4px" }}>
            <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#25d366", letterSpacing: "0.2px" }}>
              {filtered.length} {filtered.length === 1 ? "Account" : "Accounts"}
            </span>
          </div>
        </div>

        {/* MOBILE CARD FEED */}
        <div style={{ flex: 1, padding: "10px 10px 28px", display: "flex", flexDirection: "column", gap: "16px" }}>
          {loading ? (
            <div style={{ padding: "36px 16px", textAlign: "center", color: "#8696a0", fontSize: "0.95rem" }}>
              Loading company accounts…
            </div>
          ) : error ? (
            <div style={{ padding: "36px 16px", textAlign: "center", color: "#fda4af", fontSize: "0.95rem" }}>
              {error}
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: "48px 16px", textAlign: "center", color: "#8696a0", fontSize: "0.95rem" }}>
              No company accounts found.
            </div>
          ) : (
            filtered.map((acc) => {
              const displayName = String(acc.name || acc.username || "Company").trim();
              return (
                <article
                  key={acc.id}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "0",
                  }}
                >
                  {/* WHITE ROUNDED CONTENT CARD */}
                  <div
                    style={{
                      background: "#ffffff",
                      borderRadius: "14px",
                      padding: "12px 14px 16px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                      boxSizing: "border-box",
                    }}
                  >
                    <h2
                      style={{
                        margin: 0,
                        width: "100%",
                        textAlign: "center",
                        fontFamily: "Georgia, 'Times New Roman', serif",
                        fontSize: "1.55rem",
                        fontWeight: 800,
                        color: "#ff0090",
                        textTransform: "uppercase",
                        letterSpacing: "0.6px",
                        lineHeight: 1.15,
                      }}
                    >
                      {displayName}
                    </h2>

                    <div
                      style={{
                        width: "100%",
                        aspectRatio: "4 / 3",
                        borderRadius: "10px",
                        overflow: "hidden",
                        background: "#f1f5f9",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {acc.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={acc.image_url}
                          alt={displayName}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                            display: "block",
                          }}
                        />
                      ) : (
                        <ImageIcon size={64} color="#64748b" strokeWidth={1.8} />
                      )}
                    </div>
                  </div>

                  {/* BOTTOM ACTION / CONTACT BAR */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "10px 6px 6px",
                      borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                      <button type="button" aria-label="Like" style={iconBtnStyle}>
                        <Heart size={20} strokeWidth={1.9} />
                      </button>
                      <button type="button" aria-label="Comment" style={iconBtnStyle}>
                        <MessageCircle size={20} strokeWidth={1.9} />
                      </button>
                      <button type="button" aria-label="Repost" style={iconBtnStyle}>
                        <Repeat2 size={20} strokeWidth={1.9} />
                      </button>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <button type="button" aria-label="Call" style={iconBtnStyle}>
                        <Phone size={18} strokeWidth={1.9} />
                      </button>
                      <button type="button" aria-label="Email" style={iconBtnStyle}>
                        <Mail size={18} strokeWidth={1.9} />
                      </button>
                      <button type="button" aria-label="Location" style={iconBtnStyle}>
                        <MapPin size={18} strokeWidth={1.9} />
                      </button>
                      <button type="button" aria-label="WhatsApp" style={iconBtnStyle}>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
                          <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
                        </svg>
                      </button>
                      <button type="button" aria-label="Share" style={iconBtnStyle}>
                        <Send size={18} strokeWidth={1.9} />
                      </button>
                      <button type="button" aria-label="Download" style={iconBtnStyle}>
                        <Download size={18} strokeWidth={1.9} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </main>
      <MobileFooter />
    </div>
  );
}
