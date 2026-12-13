// Client-visible session projection.
//
// Login/OTP responses historically included the raw Supabase session object
// (access + refresh tokens) inside `data.session`, and the login page then
// persisted the whole payload to localStorage (`userData`). Tokens must never
// reach localStorage: real auth state lives in httpOnly cookies managed by
// @supabase/ssr. This helper strips token material from anything we hand to
// the client while keeping the shape the legacy app expects
// ({ user, profile, settings, privacy }).

type SessionLike = {
  access_token?: unknown;
  refresh_token?: unknown;
  token_type?: unknown;
  expires_at?: unknown;
  expires_in?: unknown;
  user?: unknown;
  [key: string]: unknown;
};

export function toClientSession<T extends Record<string, unknown> | null | undefined>(
  data: T
): T {
  if (!data || typeof data !== "object") return data;

  const clone: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  const session = clone.session as SessionLike | undefined;

  if (session && typeof session === "object") {
    const safeSession: Record<string, unknown> = {};
    if (session.expires_at !== undefined) safeSession.expires_at = session.expires_at;
    if (session.expires_in !== undefined) safeSession.expires_in = session.expires_in;
    if (session.token_type !== undefined) safeSession.token_type = session.token_type;
    if (session.user !== undefined) safeSession.user = session.user;
    clone.session = safeSession;
  }

  // Top-level token fields are never client-visible either.
  delete clone.access_token;
  delete clone.refresh_token;

  return clone as T;
}
