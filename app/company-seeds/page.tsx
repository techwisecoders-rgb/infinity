"use client";

import { FormEvent, useState } from "react";
import { ArrowLeft, ArrowUpRight, Eye, EyeOff } from "lucide-react";
import { INFINITY_USERNAME_PREFIX, isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";
import "../login/login.css";
import MobileFooter from "@/components/mobile-footer";


interface ApiResponse {
  success?: boolean;
  message?: string;
  error?: { code?: string; message?: string };
  data?: {
    profile?: { account_type?: string | null; display_name?: string | null; username?: string | null } | null;
    session?: Record<string, unknown> | null;
    [key: string]: unknown;
  };
}

export default function CompanySeedsPage() {
  const [mode, setMode] = useState<"register" | "login">("register");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("universalcompanyteam@gmail.com");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"details" | "otp">("details");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const isRegister = mode === "register";

  function switchMode(next: "register" | "login") {
    setMode(next);
    setStep("details");
    setOtp("");
    setError("");
    setMessage("");
  }

  async function handleSendOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const trimmedName = displayName.trim();
    const cleanedUsernameBody = stripUsernamePrefix(username);
    const formattedUsername = normalizeInfinityUsername(cleanedUsernameBody);
    const normalizedEmail = email.trim().toLowerCase();

    if (isRegister && trimmedName.length < 2) {
      setError("Enter the company page name.");
      return;
    }
    if (!isValidUsernameBody(cleanedUsernameBody)) {
      setError(`UNIQUE IDL must be ${INFINITY_USERNAME_PREFIX} followed by 3–30 letters, numbers, or underscores.`);
      return;
    }
    if (normalizedEmail !== "universalcompanyteam@gmail.com") {
      setError("Only universalcompanyteam@gmail.com is allowed here.");
      return;
    }
    if (!password) {
      setError("Enter the access password.");
      return;
    }
    if (isRegister && password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const endpoint = isRegister ? "/api/company-seeds/send-otp" : "/api/company-seeds/login-send-otp";
      const payload = isRegister
        ? {
            display_name: trimmedName,
            username: formattedUsername,
            email: normalizedEmail,
            password,
            confirm_password: confirmPassword,
          }
        : {
            username: formattedUsername,
            email: normalizedEmail,
            password,
          };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok || !result.success) {
        throw new Error(result.error?.message || "Could not send verification OTP.");
      }
      setStep("otp");
      setOtp("");
      setMessage(result.message || "A 6-digit verification code has been sent to universalcompanyteam@gmail.com.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const normalizedOtp = otp.replace(/\D/g, "").slice(0, 6);
    if (normalizedOtp.length !== 6) {
      setError("Enter the 6-digit code sent to universalcompanyteam@gmail.com.");
      return;
    }

    setLoading(true);
    try {
      const endpoint = isRegister ? "/api/company-seeds/verify" : "/api/company-seeds/login-verify";
      const payload = isRegister
        ? {
            display_name: displayName.trim(),
            username: normalizeInfinityUsername(username),
            email: email.trim().toLowerCase(),
          ...(isRegister && phone.trim() ? { phone: phone.trim() } : {}),
            password,
            otp: normalizedOtp,
          }
        : {
            username: normalizeInfinityUsername(username),
            email: email.trim().toLowerCase(),
          ...(isRegister && phone.trim() ? { phone: phone.trim() } : {}),
            password,
            otp: normalizedOtp,
          };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as ApiResponse;
      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.error?.message || "Invalid or expired 6-digit code.");
      }

      try {
        localStorage.setItem("userData", JSON.stringify(result.data));
        localStorage.setItem("infinityActiveAccountType", "personal");
        localStorage.setItem("infinityActivePageView", "personal");
      } catch {
        // ignore storage errors
      }
      window.location.replace("/?openProfile=1&accountType=personal");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify OTP.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page" style={{ minHeight: "100svh", display: "flex", flexDirection: "column" }}>
      <div className="auth-background-glow auth-background-glow-cyan" aria-hidden="true" />
      <div className="auth-background-glow auth-background-glow-pink" aria-hidden="true" />
      <div className="auth-grid-pattern" aria-hidden="true" />

      <header className="auth-topbar">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- full-document load required to bootstrap the legacy SPA */}
        <a href="/" className="auth-back-link"><ArrowLeft size={15} /> Back to home</a>
      </header>

      <div className="auth-layout" style={{ flex: 1 }}>
        <section className="auth-workspace" aria-label="Planting Company Seeds">
          <div className="auth-card-topline"><span /><span /><span /></div>
          <div className="auth-card">
            <div className="auth-mode-switch" aria-label="Company Seeds mode" style={{ marginBottom: "18px" }}>
              <button
                type="button"
                className={!isRegister ? "active" : ""}
                aria-pressed={!isRegister}
                onClick={() => switchMode("login")}
              >
                Sign in
              </button>
              <button
                type="button"
                className={isRegister ? "active" : ""}
                aria-pressed={isRegister}
                onClick={() => switchMode("register")}
              >
                Create account <ArrowUpRight size={14} />
              </button>
            </div>

            {step === "details" ? (
              <div className="auth-form-content">
                <div className="auth-form-heading">
                  <span className="auth-step-label" style={{ fontSize: "12px", letterSpacing: "0.8px" }}>STEP 01:</span>
                  <h3 style={{ fontSize: "clamp(20px, 5vw, 25px)", fontWeight: 900, letterSpacing: "0.4px", textTransform: "uppercase", margin: "4px 0 8px" }}>
                    {isRegister ? "PLANTING COMPANY SEEDS" : "COMPANY SEEDS SIGN IN"}
                  </h3>
                </div>

                {error && <div role="alert" className="auth-alert auth-alert-error">{error}</div>}
                {message && <div role="status" className="auth-alert auth-alert-success">{message}</div>}

                <form onSubmit={handleSendOtp} className="auth-fields">
                  {isRegister && (
                    <div className="auth-field">
                      <input
                        id="seed-display-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Name"
                      />
                    </div>
                  )}

                  <div className="auth-field">
                    <label htmlFor="seed-username" style={{ textTransform: "uppercase", letterSpacing: "0.4px" }}>UNIQUE IDL</label>
                    <div className="auth-input-with-prefix">
                      <span aria-hidden="true">{INFINITY_USERNAME_PREFIX}</span>
                      <input
                        id="seed-username"
                        type="text"
                        required
                        minLength={3}
                        maxLength={30}
                        value={username}
                        onChange={(e) => setUsername(stripUsernamePrefix(e.target.value).replace(/[^a-zA-Z0-9_]/g, "").slice(0, 30))}
                        placeholder="idl link"
                      />
                    </div>
                    <span className="auth-field-hint">
                      {isRegister
                        ? `Saved as ${INFINITY_USERNAME_PREFIX}${username || "idl link"} · 3–30 letters, numbers and underscores`
                        : `Sign in using your existing ${INFINITY_USERNAME_PREFIX}username`}
                    </span>
                  </div>

                  <div className="auth-field">
                    <label htmlFor="seed-email">Email address</label>
                    <input
                      id="seed-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="universalcompanyteam@gmail.com"
                    />
                  </div>

                  {isRegister && (
                    <div className="auth-field">
                      <label htmlFor="seed-phone">Phone number</label>
                      <input
                        id="seed-phone"
                        type="tel"
                        autoComplete="tel"
                        inputMode="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="e.g. +91 9876543210"
                      />
                    </div>
                  )}

                  <div className="auth-field">
                    <label htmlFor="seed-password">Password</label>
                    <div style={{ display: "flex", alignItems: "center", position: "relative", width: "100%" }}>
                      <input
                        id="seed-password"
                        type={showPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        style={{ width: "100%", paddingRight: "42px" }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        style={{
                          position: "absolute",
                          right: "10px",
                          background: "transparent",
                          border: "none",
                          color: "#e11d48",
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: "4px",
                        }}
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>

                  {isRegister && (
                    <div className="auth-field">
                      <label htmlFor="seed-confirm-password">Confirm password</label>
                      <div style={{ display: "flex", alignItems: "center", position: "relative", width: "100%" }}>
                        <input
                          id="seed-confirm-password"
                          type={showConfirmPassword ? "text" : "password"}
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Enter your password again"
                          style={{ width: "100%", paddingRight: "42px" }}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                          style={{
                            position: "absolute",
                            right: "10px",
                            background: "transparent",
                            border: "none",
                            color: "#e11d48",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            padding: "4px",
                          }}
                        >
                          {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>
                  )}

                  <button type="submit" disabled={loading} className="auth-primary-button">
                    <span>
                      {loading
                        ? "Sending 6-digit OTP…"
                        : isRegister
                          ? "Continue & send 6-digit OTP"
                          : "Verify password & send 6-digit OTP"}
                    </span>
                    <span className="auth-button-arrow" aria-hidden="true">↗</span>
                  </button>
                </form>
              </div>
            ) : (
              <div className="auth-form-content">
                <div className="auth-form-heading">
                  <span className="auth-step-label">STEP 02 · 6-DIGIT OTP VERIFICATION</span>
                  <h3>Verify OTP</h3>
                  <p>
                    Enter the 6-digit code sent to <strong>universalcompanyteam@gmail.com</strong> to{" "}
                    {isRegister ? (
                      <>create <strong>{displayName.trim()}</strong> ({INFINITY_USERNAME_PREFIX}{username})</>
                    ) : (
                      <>sign in as <strong>{INFINITY_USERNAME_PREFIX}{username}</strong></>
                    )}.
                  </p>
                </div>

                {error && <div role="alert" className="auth-alert auth-alert-error">{error}</div>}
                {message && <div role="status" className="auth-alert auth-alert-success">{message}</div>}

                <form onSubmit={handleVerifyOtp} className="auth-fields">
                  <div className="auth-field">
                    <label htmlFor="seed-otp">6-digit verification code</label>
                    <input
                      id="seed-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="000000"
                      className="auth-otp-input"
                      autoFocus
                    />
                  </div>

                  <button type="submit" disabled={loading || otp.length !== 6} className="auth-primary-button">
                    <span>
                      {loading
                        ? "Verifying…"
                        : isRegister
                          ? "Verify OTP & create company page"
                          : "Verify OTP & sign in"}
                    </span>
                    <span className="auth-button-arrow" aria-hidden="true">↗</span>
                  </button>
                </form>

                <div className="auth-otp-actions">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setStep("details");
                      setOtp("");
                      setError("");
                      setMessage("");
                    }}
                  >
                    Back
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
      <MobileFooter />
    </main>
  );
}
