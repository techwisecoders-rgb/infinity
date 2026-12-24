"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  Check,
  GraduationCap,
  Landmark,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { AuthForm } from "@/components/auth/AuthForm";
import "./login.css";

type AccountType = "personal" | "student" | "creator" | "business" | "government";

const accountOptions: Array<{
  value: AccountType;
  label: string;
  description: string;
  icon: typeof UserRound;
}> = [
  { value: "personal", label: "User", description: "", icon: UserRound },
  { value: "student", label: "Student", description: "", icon: GraduationCap },
  { value: "creator", label: "Work", description: "", icon: BriefcaseBusiness },
  { value: "business", label: "Business", description: "", icon: Building2 },
  { value: "government", label: "GOVERNMENT PORTAL", description: "", icon: Landmark },
];

function safeRedirectPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

/** Typed shape of the /api/auth/otp/verify payload handed to onSuccess. */
interface LoginSuccessData {
  profile?: { account_type?: string | null } | null;
  session?: Record<string, unknown> | null;
  [key: string]: unknown;
}

function accountTypeFromParam(value: string | null): AccountType {
  return value === "student" || value === "creator" || value === "business" || value === "government" ? value : "personal";
}

function LoginPageContent() {
  const searchParams = useSearchParams();

  // Initial state derived from the URL params instead of syncing it via an
  // effect (avoids a cascading re-render + flash of the wrong account type).
  const [accountType, setAccountType] = useState<AccountType>(() =>
    accountTypeFromParam(searchParams.get("type")),
  );
  const [showRegister, setShowRegister] = useState(() => searchParams.get("register") === "true");
  const [redirectTo] = useState(() => safeRedirectPath(searchParams.get("next")));

  function updateQuery(nextType: AccountType, register: boolean) {
    const params = new URLSearchParams(window.location.search);
    params.set("type", nextType);
    if (register) params.set("register", "true");
    else params.delete("register");
    window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
  }

  const handleLoginSuccess = (data: LoginSuccessData) => {
    try {
      // Defense-in-depth: never persist session tokens to localStorage even
      // if an API response includes them. Auth state lives in httpOnly
      // cookies; localStorage only caches the public profile projection the
      // legacy app reads for prefill/avatar (stripped again server-side).
      const safeData: LoginSuccessData = { ...data };
      if (safeData.session && typeof safeData.session === "object") {
        const safeSession = { ...safeData.session };
        delete safeSession.access_token;
        delete safeSession.refresh_token;
        safeData.session = safeSession;
      }
      delete safeData.access_token;
      delete safeData.refresh_token;
      localStorage.setItem("userData", JSON.stringify(safeData));
      if (data?.profile?.account_type) {
        const typeKey = data.profile.account_type;
        localStorage.setItem("infinityActiveAccountType", typeKey);
        localStorage.setItem("infinityActivePageView", typeKey);
        try {
          const sessions = JSON.parse(localStorage.getItem("infinityAccountSessions") || "{}") || {};
          sessions[typeKey] = safeData;
          localStorage.setItem("infinityAccountSessions", JSON.stringify(sessions));
          const stack = JSON.parse(localStorage.getItem("infinityAccountStack") || "[]");
          const nextStack = Array.isArray(stack) ? stack.filter((t: string) => t !== typeKey) : [];
          nextStack.push(typeKey);
          localStorage.setItem("infinityAccountStack", JSON.stringify(nextStack));
        } catch {}
      }
    } catch (storageError) {
      console.warn("Could not cache the signed-in user in this browser.", storageError);
    }
    // Carry the verified account type in the URL so the legacy app can land
    // the user directly on their page (worker / business / user / student)
    // instead of depending only on cached localStorage state. An explicit
    // `next` param from the caller still wins.
    const verifiedType =
      data?.profile?.account_type === "student" ||
      data?.profile?.account_type === "creator" ||
      data?.profile?.account_type === "business" ||
      data?.profile?.account_type === "government" ||
      data?.profile?.account_type === "personal"
        ? data.profile.account_type
        : accountType;
    const targetPath =
      redirectTo === "/"
        ? `/?openProfile=1&accountType=${encodeURIComponent(verifiedType)}`
        : redirectTo;
    // Hard navigation, not router.replace(): the home page is the legacy
    // single-page app whose whole bootstrap (including the auth sync that
    // opens the profile) runs on script load / DOMContentLoaded. A soft
    // Next.js navigation does not re-execute legacy.js, and its RSC payload
    // fetch + router.refresh() can be stalled or raced by the Hostinger
    // reverse proxy, leaving the user stuck on the login page even though
    // OTP verification succeeded. A full navigation boots the legacy app
    // cleanly and /api/auth/me picks up the session cookies set by verify.
    window.location.replace(targetPath);
  };

  return (
    <main className="auth-page">
      <div className="auth-background-glow auth-background-glow-cyan" aria-hidden="true" />
      <div className="auth-background-glow auth-background-glow-pink" aria-hidden="true" />
      <div className="auth-grid-pattern" aria-hidden="true" />

      <header className="auth-topbar">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full-document load required to bootstrap the legacy SPA */}
        <a href="/" className="auth-brand" aria-label="Infinity home">
          <span className="auth-brand-mark">∞</span>
          <span className="auth-brand-word">INFINITY</span>
          <span className="auth-brand-divider" />
          <span className="auth-brand-caption">SOCIAL ECOSYSTEM</span>
        </a>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full-document load required to bootstrap the legacy SPA */}
        <a href="/" className="auth-back-link"><ArrowLeft size={15} /> Back to home</a>
      </header>

      <div className="auth-layout">
<section className="auth-workspace" aria-label={showRegister ? "Create an account" : "Sign in"}>
          <div className="auth-card-topline"><span /><span /><span /></div>
          <div className="auth-card">
            <div className="auth-card-eyebrow">
              <span className="auth-card-eyebrow-icon"><ShieldCheck size={16} /></span>
              <span>SECURE ACCESS</span>
              <span className="auth-card-eyebrow-line" />
              <span className="auth-encrypted-label">ENCRYPTED</span>
            </div>

            <div className="auth-card-heading">
              <h2>{showRegister ? "Join Infinity." : "Welcome back."}</h2>
            </div>

            <div className="auth-mode-switch" aria-label="Authentication mode">
              <button
                type="button"
                className={!showRegister ? "active" : ""}
                aria-pressed={!showRegister}
                onClick={() => { setShowRegister(false); updateQuery(accountType, false); }}
              >
                Sign in
              </button>
              <button
                type="button"
                className={showRegister ? "active" : ""}
                aria-pressed={showRegister}
                onClick={() => { setShowRegister(true); updateQuery(accountType, true); }}
              >
                Create account <ArrowUpRight size={14} />
              </button>
            </div>

            <div className="auth-account-heading">
              <span>ACCOUNT TYPE</span>
              <span className="auth-account-step">01 / 02</span>
            </div>
            <div className="auth-account-options">
              {accountOptions.map((option) => {
                const Icon = option.icon;
                const selected = accountType === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setAccountType(option.value);
                      updateQuery(option.value, showRegister);
                    }}
                    className={`auth-account-option${option.value === "government" ? " auth-account-option-government" : ""}${selected ? " selected" : ""}`}
                  >
                    {option.value !== "government" && <Icon size={19} strokeWidth={1.8} />}
                    <span className="auth-account-option-text"><strong>{option.label}</strong>{option.description ? <small>{option.description}</small> : null}</span>
                    <span className="auth-account-radio">{selected && <Check size={option.value === "government" ? 13 : 11} />}</span>
                  </button>
                );
              })}
            </div>

            <div className="auth-form-divider"><span /> <span>{showRegister ? "YOUR DETAILS" : "SIGN IN DETAILS"}</span> <span /></div>

            <AuthForm
              key={`${accountType}-${showRegister ? "register" : "login"}`}
              onSuccess={handleLoginSuccess}
              accountType={accountType}
              mode={showRegister ? "register" : "login"}
            />

            <div className="auth-card-footer">
              <span>By continuing, you agree to use Infinity responsibly.</span>
              <span className="auth-card-footer-mark">∞</span>
            </div>
          </div>
          <div className="auth-help-line">Password sign-in and secure registration powered by Infinity</div>
        </section>
      </div>
      <footer className="auth-page-footer"><span>© {new Date().getFullYear()} INFINITY</span><span>CONNECT · CREATE · GROW</span></footer>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="auth-loading">Loading secure access…</main>}>
      <LoginPageContent />
    </Suspense>
  );
}
