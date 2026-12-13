import { NextResponse } from "next/server";
import { isPrivateOrLocalHost } from "@/lib/ssrf";

function normalizeShareUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const driveMatch = u.hostname.includes("drive.google.com") && u.pathname.match(/\/file\/d\/([^/]+)/);
    if (driveMatch) {
      return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
    }
    const driveOpenId = u.hostname.includes("drive.google.com") ? u.searchParams.get("id") : null;
    if (driveOpenId) {
      return `https://drive.google.com/uc?export=download&id=${driveOpenId}`;
    }
    if (u.hostname.includes("dropbox.com")) {
      u.searchParams.delete("dl");
      u.searchParams.set("raw", "1");
      return u.toString();
    }
    if (u.hostname === "github.com" && u.pathname.includes("/blob/")) {
      return `https://raw.githubusercontent.com${u.pathname.replace("/blob/", "/")}`;
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawUrl = searchParams.get("url");
  if (!rawUrl) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(normalizeShareUrl(rawUrl));
    if (targetUrl.protocol !== "https:") {
      return NextResponse.json({ error: "Only https URLs are allowed" }, { status: 400 });
    }
    if (isPrivateOrLocalHost(targetUrl.hostname)) {
      return NextResponse.json({ error: "URL host is not allowed" }, { status: 400 });
    }
    // Block non-standard ports (SSRF probing of internal services).
    if (targetUrl.port && targetUrl.port !== "443") {
      return NextResponse.json({ error: "URL port is not allowed" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }

  try {
    const reqHeaders: Record<string, string> = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "image/*,video/*,audio/*,text/html;q=0.9,*/*;q=0.8",
    };
    const rangeHeader = request.headers.get("range");
    if (rangeHeader) {
      reqHeaders["Range"] = rangeHeader;
    }

    const upstream = await fetch(targetUrl.toString(), {
      headers: reqHeaders,
      redirect: "manual",
    });

    // Never follow redirects blindly: the target could bounce us to an
    // internal address. Only allow same-scheme https redirects to public hosts.
    if ([301, 302, 303, 307, 308].includes(upstream.status)) {
      const location = upstream.headers.get("location");
      if (!location) {
        return NextResponse.json({ error: "Upstream redirect without location" }, { status: 502 });
      }
      let redirectTarget: URL;
      try {
        redirectTarget = new URL(location, targetUrl);
      } catch {
        return NextResponse.json({ error: "Invalid redirect location" }, { status: 502 });
      }
      if (
        redirectTarget.protocol !== "https:" ||
        isPrivateOrLocalHost(redirectTarget.hostname) ||
        (redirectTarget.port && redirectTarget.port !== "443")
      ) {
        return NextResponse.json({ error: "Redirect target is not allowed" }, { status: 403 });
      }
      return NextResponse.redirect(redirectTarget.toString(), { status: 302 });
    }

    if (!upstream.ok && upstream.status !== 206) {
      return NextResponse.json({ error: `Upstream ${upstream.status}` }, { status: 502 });
    }

    const contentType = upstream.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      const html = await upstream.text();
      const ogMatch =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
        html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
      if (ogMatch?.[1]) {
        // The og:image URL comes from an untrusted page: apply the same SSRF
        // rules as the main fetch (https only, public host, port 443) and
        // never follow its redirects blindly.
        let resolvedImg: URL;
        try {
          resolvedImg = new URL(ogMatch[1], targetUrl);
        } catch {
          return NextResponse.json({ error: "URL did not resolve to media" }, { status: 415 });
        }
        if (
          resolvedImg.protocol !== "https:" ||
          isPrivateOrLocalHost(resolvedImg.hostname) ||
          (resolvedImg.port && resolvedImg.port !== "443")
        ) {
          return NextResponse.json({ error: "URL did not resolve to media" }, { status: 415 });
        }
        const imgRes = await fetch(resolvedImg.toString(), {
          headers: { "User-Agent": "Mozilla/5.0", Accept: "image/*,*/*;q=0.8" },
          redirect: "manual",
        });
        if ([301, 302, 303, 307, 308].includes(imgRes.status)) {
          return NextResponse.json({ error: "URL did not resolve to media" }, { status: 415 });
        }
        if (imgRes.ok) {
          const imgType = imgRes.headers.get("content-type") || "image/jpeg";
          if (!imgType.startsWith("image/")) {
            return NextResponse.json({ error: "URL did not resolve to media" }, { status: 415 });
          }
          const buf = await imgRes.arrayBuffer();
          if (buf.byteLength > 15 * 1024 * 1024) {
            return NextResponse.json({ error: "URL did not resolve to media" }, { status: 415 });
          }
          return new NextResponse(buf, {
            status: 200,
            headers: {
              "Content-Type": imgType,
              "Cache-Control": "public, max-age=3600",
            },
          });
        }
      }
      return NextResponse.json({ error: "URL did not resolve to media" }, { status: 415 });
    }

    const resHeaders = new Headers();
    resHeaders.set("Content-Type", contentType || "application/octet-stream");
    resHeaders.set("Cache-Control", "public, max-age=3600");
    const acceptRanges = upstream.headers.get("accept-ranges");
    if (acceptRanges) resHeaders.set("Accept-Ranges", acceptRanges);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) resHeaders.set("Content-Range", contentRange);
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) resHeaders.set("Content-Length", contentLength);

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch {
    // Generic error only: upstream exception messages can leak internal
    // addresses/ports to unauthenticated callers.
    return NextResponse.json({ error: "Proxy fetch failed" }, { status: 502 });
  }
}
