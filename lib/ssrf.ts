// SSRF guard shared by the media proxy (and covered by unit tests).
// Only public https URLs on the default port are acceptable fetch targets.

export function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host.startsWith("[::1")
  ) {
    return true;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  }
  return false;
}

/**
 * Parse a URL (optionally relative to `base`) and return it only when it is
 * an https URL on port 443 pointing at a public host. Otherwise null.
 */
export function parsePublicHttpsUrl(raw: string, base?: string): URL | null {
  try {
    const url = base ? new URL(raw, base) : new URL(raw);
    if (url.protocol !== "https:") return null;
    if (isPrivateOrLocalHost(url.hostname)) return null;
    if (url.port && url.port !== "443") return null;
    return url;
  } catch {
    return null;
  }
}
