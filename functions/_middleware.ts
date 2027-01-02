import { GUEST_LINK_DESCRIPTION, GUEST_LINK_TITLE, isGuestLinkPath } from "./_lib/guestLinkPreview";
import {
  isRewriteEligibleHost,
  isMarketplaceHost,
  buildMetaRewriteValues,
  buildTenantLodgingJsonLd,
  serializeSafeJsonLd,
  type TenantSiteMeta,
} from "./_lib/tenantSiteMeta";
import { apexRedirectForHost, buildAtlasHostCanonical, isAtlasSelfCanonicalHost } from "./_lib/atlasHostCanonical";
import { TtlCache } from "./_lib/ttlCache";
import {
  isMarketplaceRewriteRoute,
  extractListingIdFromPath,
  buildMarketplaceMetaValues,
  fetchMarketplaceListingsCached,
} from "./_lib/marketplaceSiteMeta";


/**
 * TASK-4905 / ADR-0018 (2026-07-16 amendment): root-level Cloudflare Pages Function middleware.
 * Runs for every request to the `atlas-guest-portal` Pages project (Pages Functions convention:
 * a root `_middleware.ts` wraps the whole site, including nested route Functions and the SPA
 * static-asset fallback). Intercepts the eventual HTML response and rewrites `og:title` /
 * `og:description` / `og:image` / `og:url` / `twitter:*` / `<link rel="canonical">` / `<title>`
 * to the resolved tenant's own property meta, so WhatsApp's (and any other) non-JS link-unfurling
 * crawler sees THAT tenant's name/description/photo instead of Atlas's static fallback.
 *
 * Does NOT replace the existing runtime DOM rewrite (`SEO.tsx`/`TenantJsonLd.tsx`, ADR-0018
 * Option 3) — both layers remain active; this one only matters for clients that never execute the
 * SPA's JavaScript.
 *
 * FAIL-OPEN CONTRACT (hard requirement): every branch below that could throw — content-type
 * sniffing, host parsing, the API fetch, JSON parsing, and the HTMLRewriter transform itself — is
 * wrapped in the outer `try/catch`. ANY failure returns the original, untouched response. A bug
 * in this file can never take the portal down; at worst a social-preview shows Atlas's default
 * tags instead of the tenant's own, which is the exact behavior before this task shipped.
 */

interface Env {
  ATLAS_API_BASE_URL?: string;
  /** TASK-7207 / ADR-0096: shared secret the Worker sends as X-Atlas-Worker-Proxy. */
  ATLAS_WORKER_PROXY_SECRET?: string;
  /** Same Pages variable the SPA inlines into getPublicSiteOrigin(); read for the Atlas home canonical. */
  VITE_PUBLIC_SITE_ORIGIN?: string;
}

// Minimal local typing for the Cloudflare Workers runtime's HTMLRewriter global — deliberately
// NOT importing `@cloudflare/workers-types` (matches the existing convention in
// `functions/assets/[[path]].ts`: no build-time dependency on Workers types; this file is bundled
// by `wrangler pages functions build`, which provides the real global at runtime, and is outside
// `tsconfig.app.json`'s `include` so it is not part of `npm run typecheck` either).
interface RewriterElement {
  setAttribute(name: string, value: string): void;
  setInnerContent(content: string, options?: { html?: boolean }): void;
  remove(): void;
  append?(content: string, options?: { html?: boolean }): void;
  after?(content: string, options?: { html?: boolean }): void;
}

interface RewriterElementHandlers {
  element(el: RewriterElement): void;
}
declare class HTMLRewriter {
  on(selector: string, handlers: RewriterElementHandlers): HTMLRewriter;
  transform(response: Response): Response;
}

// ADR-0018 amendment: "cache ... for a short TTL (e.g. 5 minutes)".
const SITE_META_TTL_MS = 5 * 60 * 1000;

// `null` is cached too (a resolved "no tenant meta for this host" — 404/unresolved) so a
// mistyped or attacker-probed host does not trigger an API round-trip on every crawler hit.
const siteMetaCache = new TtlCache<TenantSiteMeta | null>(SITE_META_TTL_MS);

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** TASK-10164: path-aware clickjacking policy — embed routes stay framable; everything else 'none'. */
function isEmbedFramablePath(pathname: string): boolean {
  return pathname === "/embed.js" || pathname.startsWith("/embed/");
}

function stripFrameAncestors(csp: string): string {
  return csp
    .replace(/frame-ancestors\s+[^;]+;?/gi, "")
    .replace(/;\s*;/g, ";")
    .replace(/^\s*;\s*/, "")
    .replace(/;\s*$/, "")
    .trim();
}

function mergeFrameAncestorsIntoCsp(csp: string, frameAncestors: string): string {
  const without = stripFrameAncestors(csp);
  const directive = `frame-ancestors ${frameAncestors}`;
  if (!without) return directive;
  return `${without.replace(/;?\s*$/, "")}; ${directive}`;
}

function collectCspValues(headers: Headers): string[] {
  const values: string[] = [];
  headers.forEach((value, key) => {
    if (key.toLowerCase() === "content-security-policy") values.push(value);
  });
  return values;
}

function applyFrameProtection(request: Request, response: Response): Response {
  const pathname = new URL(request.url).pathname;
  const embed = isEmbedFramablePath(pathname);
  const frameAncestors = embed ? "https: http:" : "'none'";
  const xfo = embed ? "ALLOWALL" : "SAMEORIGIN";

  const headers = new Headers(response.headers);
  const csps = collectCspValues(headers);
  headers.delete("content-security-policy");
  const base = csps[0] ?? "";
  headers.set("content-security-policy", mergeFrameAncestorsIntoCsp(base, frameAncestors));
  headers.set("x-frame-options", xfo);

  const isHead = request.method.toUpperCase() === "HEAD";
  if (isHead && response.body) {
    void response.body.cancel().catch(() => {});
  }
  return new Response(isHead ? null : response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function fetchTenantSiteMeta(host: string, apiBase: string): Promise<TenantSiteMeta | null> {
  const cached = siteMetaCache.get(host);
  if (cached !== undefined) return cached;

  const res = await fetch(`${apiBase}/api/public/tenant-site-meta?domain=${encodeURIComponent(host)}`, {
    headers: { Accept: "application/json" },
  });

  if (!res.ok) {
    // 404 (unresolved host) or any upstream error — cache the negative result too, still short TTL.
    siteMetaCache.set(host, null);
    return null;
  }

  const meta = (await res.json()) as TenantSiteMeta;
  siteMetaCache.set(host, meta);
  return meta;
}

/**
 * TASK-101940: an Atlas direct-booking host's static shell carries an empty canonical/og:url, which
 * every JS-blind client reads as "no canonical". Set both to the value SEO.tsx sets after hydration
 * (`_lib/atlasHostCanonical.ts`); every host or route that has no such value is returned untouched.
 * Runs inside onRequest's try/catch, so any throw here fails open exactly like the tenant rewrite.
 */
function rewriteAtlasHostCanonical(
  request: Request,
  env: Env,
  framed: Response,
  url: URL,
  host: string,
  forwardedHost: string,
): Response {
  // Direct traffic only: behind the router Worker `url` is the Pages origin, so a canonical built
  // from it would name *.pages.dev instead of the public host.
  if (forwardedHost || !isAtlasSelfCanonicalHost(host)) return framed;

  const canonical = buildAtlasHostCanonical(url.toString(), env.VITE_PUBLIC_SITE_ORIGIN);
  if (!canonical) return framed;

  const rewriter = new HTMLRewriter()
    .on('link[rel="canonical"]', {
      element(el: RewriterElement) {
        el.setAttribute("href", canonical);
      },
    })
    .on('meta[property="og:url"]', {
      element(el: RewriterElement) {
        el.setAttribute("content", canonical);
      },
    });

  return applyFrameProtection(request, rewriter.transform(framed));
}

/** TASK-10300033: a guest link on atlastays.com gets a neutral title and link preview. */
function rewriteGuestLinkHead(request: Request, framed: Response): Response {
  const set = (value: string) => ({
    element(el: RewriterElement) {
      el.setAttribute("content", value);
    },
  });
  const drop = {
    element(el: RewriterElement) {
      el.remove();
    },
  };
  const rewriter = new HTMLRewriter()
    .on("title", {
      element(el: RewriterElement) {
        el.setInnerContent(GUEST_LINK_TITLE);
      },
    })
    .on('meta[name="description"]', set(GUEST_LINK_DESCRIPTION))
    .on('meta[property="og:title"]', set(GUEST_LINK_TITLE))
    .on('meta[property="og:description"]', set(GUEST_LINK_DESCRIPTION))
    .on('meta[name="twitter:title"]', set(GUEST_LINK_TITLE))
    .on('meta[name="twitter:description"]', set(GUEST_LINK_DESCRIPTION))
    .on('meta[name="apple-mobile-web-app-title"]', set(GUEST_LINK_TITLE))
    .on('meta[property="og:site_name"]', drop)
    .on('meta[property="og:image"]', drop)
    .on('meta[name="twitter:image"]', drop);

  return applyFrameProtection(request, rewriter.transform(framed));
}

/**
 * MKT-013: edge <head> rewrite on the marketplace host (atlastays.com) for /, /homestays-in-*,
 * and /homes/*. Using HTMLRewriter, injects unique title and description, absolute self canonical
 * and og:url, raster og:image (never relative, never .svg), and LodgingBusiness JSON-LD on /homes/*.
 * Non-marketplace routes or errors fail open, preserving the original response.
 */
async function rewriteMarketplaceHostHead(
  request: Request,
  env: Env,
  framed: Response,
  url: URL,
  host: string,
): Promise<Response> {
  const pathname = url.pathname;
  if (!isMarketplaceRewriteRoute(pathname)) {
    return rewriteAtlasHostCanonical(request, env, framed, url, host, "");
  }

  const apiBase = (env.ATLAS_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
  let listing = null;
  const listingId = extractListingIdFromPath(pathname);
  if (listingId !== null && apiBase) {
    const listings = await fetchMarketplaceListingsCached(apiBase);
    listing = listings.find((l) => l.id === listingId) ?? null;
  }

  const origin = url.origin;
  const values = buildMarketplaceMetaValues(pathname, url.search, origin, listing);

  const rewriter = new HTMLRewriter()
    .on("title", {
      element(el: RewriterElement) {
        el.setInnerContent(values.title);
      },
    })
    .on('meta[name="description"]', {
      element(el: RewriterElement) {
        el.setAttribute("content", values.description);
      },
    })
    .on('meta[property="og:title"]', {
      element(el: RewriterElement) {
        el.setAttribute("content", values.title);
      },
    })
    .on('meta[property="og:description"]', {
      element(el: RewriterElement) {
        el.setAttribute("content", values.description);
      },
    })
    .on('meta[property="og:image"]', {
      element(el: RewriterElement) {
        if (values.image) el.setAttribute("content", values.image);
        else el.remove();
      },
    })
    .on('meta[property="og:url"]', {
      element(el: RewriterElement) {
        el.setAttribute("content", values.url);
      },
    })
    .on('link[rel="canonical"]', {
      element(el: RewriterElement) {
        el.setAttribute("href", values.canonical);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el: RewriterElement) {
        el.setAttribute("content", values.title);
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el: RewriterElement) {
        el.setAttribute("content", values.description);
      },
    })
    .on('meta[name="twitter:image"]', {
      element(el: RewriterElement) {
        if (values.image) el.setAttribute("content", values.image);
        else el.remove();
      },
    });

  if (values.jsonLd) {
    const serialized = serializeSafeJsonLd(values.jsonLd);
    rewriter.on("head", {
      element(el: RewriterElement) {
        if (typeof el.append === "function") {
          el.append(`\n  <script type="application/ld+json" data-json-ld-id="ssr-marketplace">${serialized}</script>\n`, { html: true });
        }
      },
    });
  }

  return applyFrameProtection(request, rewriter.transform(framed));
}

export const onRequest = async (context: {

  request: Request;
  env: Env;
  next: () => Promise<Response>;
}): Promise<Response> => {
  // TASK-102420: duplicate-alias → apex 301 BEFORE touching origin. Direct traffic only:
  // behind the Worker the URL host is *.pages.dev (never an alias), so skipping those
  // preserves the proxy flow by construction. Fail-open by shape: every parse is guarded
  // and redirect preserves path+query; garbage URLs fall through to normal handling.
  // GUEST-203: www.atlastays.com is caught by the `*.atlastays.com` router Worker, so here it arrives as the
  // Pages origin plus X-Forwarded-Host. No proxy secret is needed for this one redirect: the target is a fixed
  // address of our own, so a forged header can only send the forger to atlastays.com.
  try {
    const url = new URL(context.request.url);
    if (url.hostname.toLowerCase().endsWith(".pages.dev")) {
      const forwarded = (context.request.headers.get("x-forwarded-host") ?? "").trim().toLowerCase();
      if (forwarded === "www.atlastays.com") {
        return Response.redirect(`https://atlastays.com${url.pathname}${url.search}`, 301);
      }
    } else {
      const apex = apexRedirectForHost(context.request.url);
      if (apex) return Response.redirect(apex, 301);
    }
  } catch {
    // fall through to normal handling
  }

  const response = await context.next();
  // TASK-10164: clickjacking headers must apply even when the OG rewrite fail-opens.
  const framed = applyFrameProtection(context.request, response);

  // GUEST-218: HEAD requests carry no body per HTTP/1.1 semantics. Passing a bodyless HEAD
  // response through HTMLRewriter throws or emits a body stream in workerd (HTTP 500 on
  // *.atlastays.com tenant subdomains). Return identical status/headers with an empty body.
  if (context.request.method.toUpperCase() === "HEAD") {
    return framed;
  }

  try {
    const url = new URL(context.request.url);
    // 1st-party branded short booking links (/b/{code}) emit their own 302 redirect or
    // purpose-built OG preview HTML from functions/b/[code].ts — pass through without
    // HTMLRewriter clobbering their OG tags or triggering a redundant tenant-site-meta lookup.
    if (url.pathname === "/b" || url.pathname.startsWith("/b/")) {
      return framed;
    }

    // Only HTML documents carry OG/meta tags — every other response (API JSON, sitemap.xml,
    // hashed JS/CSS assets, images, the /.well-known runtime-config, etc.) passes through
    // untouched and never triggers the API round-trip below.
    const contentType = framed.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("text/html")) return framed;

    // TASK-7170 / TASK-7207 / ADR-0096: through the `tenant-subdomain-router` Worker the request
    // URL is the Pages origin (atlas-guest-portal.pages.dev) and the public tenant host arrives
    // via `X-Forwarded-Host`. Prefer it ONLY when provenance is proven:
    //   1. URL host is the Pages origin the Worker fetches (`*.pages.dev`), AND
    //   2. `X-Atlas-Worker-Proxy` equals `ATLAS_WORKER_PROXY_SECRET` (not a well-known proxy header).
    // Absent/mismatched secret → ignore `X-Forwarded-Host` (byte-identical to pre-TASK-7170).
    // Direct custom-domain / apex traffic never traverses the Worker and must not honour the header.
    const isWorkerProxiedOrigin = url.hostname.toLowerCase().endsWith(".pages.dev");
    const expectedSecret = (context.env.ATLAS_WORKER_PROXY_SECRET ?? "").trim();
    const proxyHeader = (context.request.headers.get("x-atlas-worker-proxy") ?? "").trim();
    const workerProvenanceOk =
      isWorkerProxiedOrigin && expectedSecret.length > 0 && constantTimeEqual(proxyHeader, expectedSecret);
    const forwardedHost = workerProvenanceOk
      ? (context.request.headers.get("x-forwarded-host") ?? "").trim().toLowerCase()
      : "";
    const host = forwardedHost || url.hostname.toLowerCase();

    // Atlas first-party hosts (marketplace apex + Atlas direct-booking domains) keep their
    // existing static/runtime OG tags — no API call, no tenant rewrite. The one exception is the
    // canonical/og:url pair on Atlas direct-booking hosts (TASK-101940), which mirrors SEO.tsx.
    if (!isRewriteEligibleHost(host)) {
      if (isMarketplaceHost(host)) {
        if (isGuestLinkPath(url.pathname)) return rewriteGuestLinkHead(context.request, framed);
        return await rewriteMarketplaceHostHead(context.request, context.env, framed, url, host);
      }
      return rewriteAtlasHostCanonical(context.request, context.env, framed, url, host, forwardedHost);
    }


    const apiBase = (context.env.ATLAS_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
    if (!apiBase) return framed; // misconfigured Pages env — fail open, not a 500

    const meta = await fetchTenantSiteMeta(host, apiBase);
    if (!meta) return framed; // unresolved host / API error — fail open to existing tags

    const values = buildMetaRewriteValues(meta, url.toString());

    const rewriter = new HTMLRewriter()
      .on("title", {
        element(el: RewriterElement) {
          el.setInnerContent(values.title);
        },
      })
      .on('meta[name="description"]', {
        element(el: RewriterElement) {
          el.setAttribute("content", values.description);
        },
      })
      .on('meta[property="og:title"]', {
        element(el: RewriterElement) {
          el.setAttribute("content", values.title);
        },
      })
      .on('meta[property="og:description"]', {
        element(el: RewriterElement) {
          el.setAttribute("content", values.description);
        },
      })
      .on('meta[property="og:image"]', {
        element(el: RewriterElement) {
          // TASK-7468 #5: omit Atlas-branded fallback on tenant hosts when no listing photo.
          if (values.image) el.setAttribute("content", values.image);
          else el.remove();
        },
      })
      .on('meta[property="og:url"]', {
        element(el: RewriterElement) {
          el.setAttribute("content", values.url);
        },
      })
      .on('link[rel="canonical"]', {
        element(el: RewriterElement) {
          el.setAttribute("href", values.canonical);
        },
      })
      .on("head", {
        element(el: RewriterElement) {
          const tenantJsonLd = buildTenantLodgingJsonLd(meta, values);
          if (typeof el.append === "function") {
            el.append(
              `\n  <script type="application/ld+json" data-json-ld-id="lodging-business">${serializeSafeJsonLd(tenantJsonLd)}</script>\n`,
              { html: true },
            );
          }
        },
      })
      .on('meta[name="twitter:title"]', {
        element(el: RewriterElement) {
          el.setAttribute("content", values.title);
        },
      })
      .on('meta[name="twitter:description"]', {
        element(el: RewriterElement) {
          el.setAttribute("content", values.description);
        },
      })
      .on('meta[name="twitter:image"]', {
        element(el: RewriterElement) {
          if (values.image) el.setAttribute("content", values.image);
          else el.remove();
        },
      })
      .on('meta[property="og:site_name"]', {
        element(el: RewriterElement) {
          el.setAttribute("content", values.title);
        },
      })
      .on('meta[name="apple-mobile-web-app-title"]', {
        element(el: RewriterElement) {
          el.setAttribute("content", values.title);
        },
      });

    return applyFrameProtection(context.request, rewriter.transform(framed));
  } catch {
    // See FAIL-OPEN CONTRACT above — never let this Function break the page.
    return framed;
  }
};
