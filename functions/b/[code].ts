import {
  buildShortLinkOgHtml,
  isSafeShortLinkTargetUrl,
  isSocialUnfurlerUserAgent,
  normalizePublicHost,
  type ShortLinkOgMeta,
} from "../_lib/shortLinkEdge";

export interface ShortLinkPagesContext {
  request: Request;
  params?: {
    code?: string | string[];
  };
  env: {
    ATLAS_API_BASE_URL?: string;
    VITE_API_BASE_URL?: string;
    API_BASE_URL?: string;
    ATLAS_WORKER_PROXY_SECRET?: string;
  };
}

interface ShortLinkApiPayload {
  targetUrl?: string | null;
  og?: ShortLinkOgMeta | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImage?: string | null;
  ogImageUrl?: string | null;
  ogSiteName?: string | null;
  title?: string | null;
  description?: string | null;
  image?: string | null;
  imageUrl?: string | null;
  siteName?: string | null;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function extractShortCode(context: ShortLinkPagesContext): string {
  const paramCode = context.params?.code;
  if (typeof paramCode === "string" && paramCode.trim().length > 0) {
    return paramCode.trim();
  }
  if (Array.isArray(paramCode) && typeof paramCode[0] === "string" && paramCode[0].trim().length > 0) {
    return paramCode[0].trim();
  }
  const pathname = new URL(context.request.url).pathname;
  const prefix = "/b/";
  const idx = pathname.toLowerCase().indexOf(prefix);
  if (idx >= 0) {
    const rawSegment = pathname.slice(idx + prefix.length).replace(/\/+$/, "");
    if (rawSegment.length > 0 && !rawSegment.includes("/")) {
      try {
        return decodeURIComponent(rawSegment).trim();
      } catch {
        return rawSegment.trim();
      }
    }
  }
  return "";
}

function resolvePublicHostAndCodeUrl(
  request: Request,
  env: ShortLinkPagesContext["env"],
): { publicHost: string; codeUrl: string } {
  const url = new URL(request.url);
  const urlHost = normalizePublicHost(url.hostname) || url.hostname.toLowerCase();
  const isWorkerProxiedOrigin = urlHost.endsWith(".pages.dev");
  const expectedSecret = (env.ATLAS_WORKER_PROXY_SECRET ?? "").trim();
  const proxyHeader = (request.headers.get("x-atlas-worker-proxy") ?? "").trim();
  const workerProvenanceOk =
    isWorkerProxiedOrigin &&
    expectedSecret.length > 0 &&
    proxyHeader.length > 0 &&
    constantTimeEqual(proxyHeader, expectedSecret);

  const forwardedHost = workerProvenanceOk
    ? normalizePublicHost(request.headers.get("x-forwarded-host"))
    : "";

  const publicHost = forwardedHost || urlHost;
  const codeUrl = forwardedHost
    ? `https://${forwardedHost}${url.pathname}`
    : `${url.origin}${url.pathname}`;

  return { publicHost, codeUrl };
}

function buildFallbackHomeRedirect(): Response {
  return new Response(null, {
    status: 302,
    headers: {
      Location: "/",
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

async function handleShortLinkRequest(context: ShortLinkPagesContext): Promise<Response> {
  const { request, env } = context;
  const code = extractShortCode(context);
  if (!code || code.includes("/")) {
    return buildFallbackHomeRedirect();
  }

  const { publicHost, codeUrl } = resolvePublicHostAndCodeUrl(request, env);
  const ua = request.headers.get("user-agent") ?? "";
  const clientIp = request.headers.get("cf-connecting-ip") ?? "";
  const isHead = request.method.toUpperCase() === "HEAD";

  const apiBase = (
    env.ATLAS_API_BASE_URL ||
    env.API_BASE_URL ||
    env.VITE_API_BASE_URL ||
    "https://api.atlaspms.in"
  ).replace(/\/+$/, "");

  const resolveUrl = `${apiBase}/api/public/b/${encodeURIComponent(code)}`;

  try {
    const upstream = await fetch(resolveUrl, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Atlas-Public-Host": publicHost,
        "X-Atlas-Request-Method": request.method,
        "X-Atlas-Client-UA": ua,
        "X-Atlas-Client-IP": clientIp,
      },
    });

    if (!upstream.ok) {
      return buildFallbackHomeRedirect();
    }

    const payload = (await upstream.json()) as ShortLinkApiPayload | null;
    const targetUrl = typeof payload?.targetUrl === "string" ? payload.targetUrl.trim() : "";

    if (!isSafeShortLinkTargetUrl(targetUrl, publicHost)) {
      return buildFallbackHomeRedirect();
    }

    if (isSocialUnfurlerUserAgent(ua)) {
      const og: ShortLinkOgMeta = {
        title: payload?.og?.title ?? payload?.ogTitle ?? payload?.title ?? null,
        description: payload?.og?.description ?? payload?.ogDescription ?? payload?.description ?? null,
        image:
          payload?.og?.image ??
          payload?.og?.imageUrl ??
          payload?.ogImage ??
          payload?.ogImageUrl ??
          payload?.image ??
          payload?.imageUrl ??
          null,
        siteName: payload?.og?.siteName ?? payload?.ogSiteName ?? payload?.siteName ?? null,
      };
      const html = buildShortLinkOgHtml({ codeUrl, targetUrl, og });
      return new Response(isHead ? null : html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }

    return new Response(null, {
      status: 302,
      headers: {
        Location: targetUrl,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  } catch {
    return buildFallbackHomeRedirect();
  }
}

/**
 * Cloudflare Pages Function resolving 1st-party branded short booking links (`GET /b/:code`):
 *  - Social/messaging unfurlers -> 200 text/html OG preview card (public, max-age=300, noindex)
 *  - Human browsers -> instant 302 Found to validated targetUrl (private, no-store, noindex)
 *  - Unknown/expired/invalid target -> graceful 302 Found to `/` (fail-closed)
 */
export async function onRequestGet(context: ShortLinkPagesContext): Promise<Response> {
  return handleShortLinkRequest(context);
}

export async function onRequestHead(context: ShortLinkPagesContext): Promise<Response> {
  return handleShortLinkRequest(context);
}
