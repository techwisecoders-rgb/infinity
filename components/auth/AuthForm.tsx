"use client";

import { FormEvent, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { INFINITY_USERNAME_PREFIX, isValidUsernameBody, normalizeInfinityUsername, stripUsernamePrefix } from "@/lib/auth/username";

type AccountType = "personal" | "student" | "creator" | "business" | "government";
type FormMode = "login" | "register";

/** Payload returned by /api/auth/otp/verify on success. */

export interface LoginSuccessData {
  profile?: { account_type?: string | null } | null;
  session?: Record<string, unknown> | null;
  [key: string]: unknown;
}

interface AuthFormProps {
  onSuccess: (data: LoginSuccessData) => void;
  accountType?: AccountType;
  mode?: FormMode;
}

interface ApiResponse {
  success?: boolean;
  requiresOtp?: boolean;
  message?: string;
  error?: { code?: string; message?: string };
  data?: LoginSuccessData | Record<string, unknown>;
}

async function readApiResponse(response: Response): Promise<ApiResponse> {
  try {
    return (await response.json()) as ApiResponse;
  } catch {
    return { success: false, error: { message: "The server returned an unreadable response. Please try again." } };
  }
}

/**
 * POST helper for the auth endpoints with a bounded wait and a friendly
 * timeout message. Previously the raw `AbortSignal.timeout` DOMException
 * ("signal timed out") was shown to users verbatim whenever the server was
 * slow — this translates it (and network failures) into actionable text.
 */
async function authJsonPost(
  url: string,
  payload: Record<string, unknown>,
): Promise<{ response: Response; result: ApiResponse }> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(payload),
    });
  } catch (fetchError) {
    const name = fetchError instanceof Error ? fetchError.name : "";
    const message = fetchError instanceof Error ? fetchError.message : "";
    if (name === "TimeoutError" || /timed?\s*out/i.test(message)) {
      throw new Error(
        "The server took too long to respond. Please check your internet connection and tap the button to try again. If a 6-digit code already arrived by email, you can enter it on the next step.",
      );
    }
    throw new Error("Could not reach the server. Please check your internet connection and try again.");
  }
  return { response, result: await readApiResponse(response) };
}

export function AuthForm({ onSuccess, accountType = "personal", mode = "login" }: AuthFormProps) {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [governmentDesignation, setGovernmentDesignation] = useState("");
  const [otp, setOtp] = useState("");
  const [forgotPassword, setForgotPassword] = useState(false);
  const [step, setStep] = useState<"details" | "otp">("details");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const isRegister = mode === "register";
  const isForgot = !isRegister && forgotPassword;
  const effectiveMode: "login" | "register" | "reset" = isRegister ? "register" : isForgot ? "reset" : "login";
  const accountLabel = accountType === "personal" ? "user" : accountType === "student" ? "student" : accountType === "creator" ? "work" : accountType === "government" ? "government" : "business";
  const nameLabel = accountType === "business" ? "Business name" : "Your full name";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const normalizedEmail = email.trim().toLowerCase();
    const cleanedUsernameBody = stripUsernamePrefix(username);
    const formattedUsername = normalizeInfinityUsername(cleanedUsernameBody);

    if (isRegister) {
      if (displayName.trim().length < 2) {
        setError(accountType === "business" ? "Enter your business name." : "Enter your full name.");
        return;
      }
      if (phone.replace(/[^0-9]/g, "").length < 7) {
        setError("Enter a valid phone number.");
        return;
      }
      if (!isValidUsernameBody(cleanedUsernameBody)) {
        setError(`Username must be ${INFINITY_USERNAME_PREFIX} followed by 3–30 letters, numbers, or underscores.`);
        return;
      }
      if (accountType === "government" && governmentDesignation.trim().length < 2) {
        setError("Enter your government designation.");
        return;
      }
    }

    if (isRegister || isForgot) {
      if (password.length < 8) {
        setError("Password must be at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("The passwords do not match.");
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = isRegister
        ? "/api/auth/password/register"
        : isForgot
          ? "/api/auth/password/forgot"
          : "/api/auth/password/login";
      const { response, result } = await authJsonPost(endpoint, {
        email: normalizedEmail,
        account_type: accountType,
        ...(!isForgot ? { password } : {}),
        ...(isRegister ? { display_name: displayName.trim(), username: formattedUsername, ...(phone.trim() ? { phone: phone.trim() } : {}), ...(accountType === "government" && governmentDesignation.trim() ? { government_designation: governmentDesignation.trim() } : {}) } : {}),
      });

      if (!response.ok || !result.success) {
        throw new Error(
          result.error?.message ||
            (isRegister ? "Could not create your account." : isForgot ? "Could not start password reset." : "Could not sign in."),
        );
      }

      setEmail(normalizedEmail);
      setOtp("");
      setStep("otp");
      setMessage(result.message || `A 6-digit verification code has been sent to ${normalizedEmail}.`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleOtpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    const normalizedOtp = otp.replace(/\D/g, "").slice(0, 6);
    if (normalizedOtp.length !== 6) {
      setError("Enter the 6-digit code sent to your email.");
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const formattedUsername = normalizeInfinityUsername(username);

    setLoading(true);
    try {
      const { response, result } = await authJsonPost("/api/auth/otp/verify", {
        email: normalizedEmail,
        otp: normalizedOtp,
        account_type: accountType,
        mode: effectiveMode,
        ...(isRegister
          ? {
              display_name: displayName.trim(),
              username: formattedUsername,
              password,
              ...(phone.trim() ? { phone: phone.trim() } : {}),
              ...(accountType === "government" && governmentDesignation.trim() ? { government_designation: governmentDesignation.trim() } : {}),
            }
          : isForgot
            ? { password }
            : {}),
      });

      if (!response.ok || !result.success || !result.data) {
        throw new Error(result.error?.message || "The 6-digit code is invalid or expired. Please try again.");
      }

      onSuccess(result.data);
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Could not verify the 6-digit code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const formattedUsername = normalizeInfinityUsername(username);
      const { response, result } = await authJsonPost("/api/auth/otp/resend", {
        email: normalizedEmail,
        account_type: accountType,
        mode: effectiveMode,
        ...(isRegister ? { display_name: displayName.trim(), username: formattedUsername } : {}),
      });
      if (!response.ok || !result.success) {
        throw new Error(result.error?.message || "Could not resend the 6-digit code. Please try again.");
      }
      setMessage(result.message || `A new 6-digit verification code has been sent to ${normalizedEmail}.`);
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : "Could not resend the code.");
    } finally {
      setLoading(false);
    }
  }

  if (step === "otp") {
    return (
      <div className="auth-form-content">
        <div className="auth-form-heading">
          <span className="auth-step-label">STEP 02 · 6-DIGIT OTP VERIFICATION</span>
          <h3>Check your inbox</h3>
          <p>Enter the 6-digit code we sent to <strong>{email}</strong> to {isRegister ? "finish creating your account" : isForgot ? "reset your password and sign in" : "complete sign in"}.</p>
        </div>

        {error && <div role="alert" className="auth-alert auth-alert-error">{error}</div>}
        {message && <div role="status" className="auth-alert auth-alert-success">{message}</div>}

        <form onSubmit={handleOtpSubmit} className="auth-fields">
          <div className="auth-field">
            <label htmlFor="auth-otp">6-digit verification code</label>
            <input
              id="auth-otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              className="auth-otp-input"
              autoFocus
            />
          </div>

          <button type="submit" disabled={loading || otp.length !== 6} className="auth-primary-button">
            <span>{loading ? "Verifying…" : isRegister ? "Verify 6-digit OTP & create account" : isForgot ? "Verify 6-digit OTP & reset password" : "Verify 6-digit OTP & sign in"}</span>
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
              setMessage("");
              setError("");
            }}
          >
            {isRegister ? "Change details" : "Back"}
          </button>
          <button type="button" disabled={loading} onClick={() => void handleResendOtp()}>
            Resend 6-digit code
          </button>
        </div>

        <div className="auth-security-note">
          <span className="auth-security-icon" aria-hidden="true">✦</span>
          <span>Never share this 6-digit code with anyone. Your password is stored with bcrypt encryption.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-form-content">
      <div className="auth-form-heading">
        <span className="auth-step-label">{isRegister ? "STEP 01 · CREATE YOUR INFINITY ACCOUNT" : "STEP 01 · SECURE SIGN IN"}</span>
        <h3>{isRegister ? "Create your account" : "Welcome back"}</h3>
        <p>
          {isRegister
            ? `Set up your ${accountLabel} profile, choose a password, and verify with a 6-digit OTP.`
            : `Sign in to your ${accountLabel} account using your email, password, and a 6-digit OTP.`}
        </p>
      </div>

      {error && <div role="alert" className="auth-alert auth-alert-error">{error}</div>}
      {message && <div role="status" className="auth-alert auth-alert-success">{message}</div>}

      <form onSubmit={handleSubmit} className="auth-fields">
        {isRegister && (
          <>
            <div className="auth-field">
              <label htmlFor="auth-display-name">{nameLabel}</label>
              <input
                id="auth-display-name"
                type="text"
                autoComplete={accountType === "business" ? "organization" : "name"}
                required
                minLength={2}
                maxLength={80}
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder={accountType === "business" ? "e.g. Infinity Technologies" : "e.g. Your full name"}
              />
            </div>
            <div className="auth-field">
              <label htmlFor="auth-username">{accountType === "government" ? <>Username / <span className="auth-field-label-sub">GOVT. ID</span></> : "Username"}</label>
              <div className="auth-input-with-prefix">
                <span aria-hidden="true">{INFINITY_USERNAME_PREFIX}</span>
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={30}
                  value={username}
                  onChange={(event) => setUsername(stripUsernamePrefix(event.target.value).replace(/[^a-zA-Z0-9_]/g, "").slice(0, 30))}
                  placeholder="idl link"
                />
              </div>
              <span className="auth-field-hint">Saved as {INFINITY_USERNAME_PREFIX}{username || "idl link"} · 3–30 letters, numbers and underscores</span>
            </div>
            {accountType === "government" && (
              <div className="auth-field">
                <label htmlFor="auth-government-designation" style={{ textTransform: "uppercase", letterSpacing: "0.4px", fontSize: "12px" }}>Government Designation</label>
                <input
                  id="auth-government-designation"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={governmentDesignation}
                  onChange={(event) => setGovernmentDesignation(event.target.value)}
                  placeholder="e.g. District Collector / Officer"
                />
              </div>
            )}
          </>
        )}

        <div className="auth-field">
          <label htmlFor="auth-email">Email address</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="universalcompanyteam@gmail.com"
          />
        </div>

        {isRegister && (
          <div className="auth-field">
            <label htmlFor="auth-phone">Phone number</label>
            <input
              id="auth-phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="e.g. +91 9876543210"
            />
          </div>
        )}

        {isForgot && (
          <div className="auth-forgot-row">
            <span className="auth-forgot-heading">FORGOT PASSWORD:</span>
            <button
              type="button"
              className="auth-forgot-back"
              onClick={() => {
                setForgotPassword(false);
                setPassword("");
                setConfirmPassword("");
                setError("");
                setMessage("");
              }}
            >
              Back to sign in
            </button>
          </div>
        )}

        <div className="auth-field">
          <label htmlFor="auth-password" className={isForgot ? "auth-recreate-label" : undefined}>
            {isForgot ? "RE-CREATE PASSWORD" : "Password"}
          </label>
          <div style={{ display: "flex", alignItems: "center", position: "relative", width: "100%" }}>
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              autoComplete={isRegister || isForgot ? "new-password" : "current-password"}
              required
              minLength={isRegister || isForgot ? 8 : 1}
              maxLength={72}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={isRegister || isForgot ? "Create a password (8+ characters)" : "Enter your password"}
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
          {(isRegister || isForgot) && <span className="auth-field-hint">Use at least 8 characters.</span>}
        </div>

        {!isRegister && !isForgot && (
          <div className="auth-forgot-row">
            <button
              type="button"
              className="auth-forgot-button"
              onClick={() => {
                setForgotPassword(true);
                setPassword("");
                setConfirmPassword("");
                setError("");
                setMessage("");
              }}
            >
              FORGOT PASSWORD:
            </button>
          </div>
        )}

        {(isRegister || isForgot) && (
          <div className="auth-field">
            <label htmlFor="auth-confirm-password">Confirm password</label>
            <div style={{ display: "flex", alignItems: "center", position: "relative", width: "100%" }}>
              <input
                id="auth-confirm-password"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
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
          <span>{loading ? "Sending 6-digit OTP…" : isRegister || isForgot ? "Continue & send 6-digit OTP" : "Verify password & send 6-digit OTP"}</span>
          <span className="auth-button-arrow" aria-hidden="true">↗</span>
        </button>
      </form>

      <div className="auth-security-note">
        <span className="auth-security-icon" aria-hidden="true">✦</span>
        <span>
          {isRegister
            ? "Passwords are encrypted with bcrypt and verified with a 6-digit email OTP."
            : isForgot
              ? "We’ll verify your new password with a 6-digit email OTP."
              : "Two-step protection: password check plus a 6-digit email OTP."}
        </span>
      </div>
    </div>
  );
}
