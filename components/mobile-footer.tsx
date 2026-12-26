"use client";

import Link from "next/link";
import { Briefcase, Home, Images, Rocket, Video } from "lucide-react";

const ITEMS = [
  { label: "IMAGES", href: "/", Icon: Images },
  { label: "VIDEOS", href: "/", Icon: Video },
  { label: "HOME", href: "/", Icon: Home, active: true },
  { label: "MENU", href: "/", Icon: Briefcase },
  { label: "SPACE", href: "/", Icon: Rocket },
];

export default function MobileFooter() {
  return (
    <nav
      aria-label="Primary navigation"
      style={{
        position: "fixed",
        left: "50%",
        bottom: 0,
        transform: "translateX(-50%)",
        width: "min(430px, 100%)",
        height: "62px",
        background: "#05070a",
        borderTop: "1px solid rgba(255, 255, 255, 0.14)",
        display: "grid",
        gridTemplateColumns: "repeat(5, 1fr)",
        alignItems: "center",
        zIndex: 1000,
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      {ITEMS.map(({ label, href, Icon, active }) => (
        <Link
          key={label}
          href={href}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "4px",
            height: "100%",
            textDecoration: "none",
            color: active ? "#ffffff" : "#9ca3af",
            fontFamily: "'Segoe UI', Roboto, sans-serif",
            fontSize: "0.62rem",
            fontWeight: 700,
            letterSpacing: "0.06em",
          }}
        >
          <Icon size={21} strokeWidth={active ? 2.4 : 2} fill={active ? "#ffffff" : "none"} />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
