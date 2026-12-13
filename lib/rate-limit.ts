// Lightweight in-process fixed-window rate limiter for auth-sensitive
// endpoints (OTP send/verify, password login/register, admin login).
// State is per server instance; behind Hostinger's proxy the client IP is
// taken from X-Forwarded-For / X-Real-IP when present.
//
// This module intentionally has no Next.js imports so the limiter core can be
// unit-tested with plain Node. `rateLimitedResponse` below lazily imports
// next/server only when actually building a response.

const buckets = new Map<string, { count: number; resetAt: number }>();

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();

  if (buckets.size > 10000) {
    for (const [k, v] of buckets) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function rateLimitedResponse(retryAfterSeconds: number) {
  const { NextResponse } = await import("next/server");
  return NextResponse.json(
    {
      success: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many attempts. Please wait a bit and try again.",
      },
    },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}
