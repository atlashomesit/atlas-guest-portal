/**
 * TASK-7170 / ADR-0096: `tenant-subdomain-router` — a deliberately logic-free passthrough
 * Worker attached to route `*.atlastays.com/*` on the atlastays.com zone.
 *
 * Cloudflare Pages rejects wildcard custom domains, so tenant direct-booking sites
 * (`<slug>.atlastays.com`) cannot be bound to the `atlas-guest-portal` Pages project
 * per-tenant. This Worker closes the gap: it fetches the same path+query on the Pages origin
 * and returns the response untouched. All tenant resolution stays where it already lives —
 * the SPA (`src/tenant/tenantContext.ts`), the TASK-4905 OG/meta Pages Function
 * (`functions/_middleware.ts`, which prefers `X-Forwarded-Host`), and atlas-api's
 * `TenantProvider.ResolveTenantFromHostAsync` — so this Worker's only failure modes are
 * Cloudflare-platform failures, not Atlas-code failures.
 *
 * LOOP GUARD (hard requirement, ADR-0096): the origin fetch must NOT carry
 * `Host: <slug>.atlastays.com`. atlastays.com is a Cloudflare zone whose wildcard route
 * points back at this Worker — forwarding the public Host would loop every request forever.
 * The public host is conveyed exclusively via `X-Forwarded-Host` / `X-Public-Origin`.
 *
 * Reserved slugs (`www`, `admin`, `api`, …) need NO handling here: the API's
 * `ReservedSlugs.All` short-circuits them to the Atlas default (verified against
 * `atlas-api/Atlas.Api/Services/Tenancy/TenantProvider.cs`, `TryResolveFromSubdomainAsync`).
 *
 * Unit contract: `tests/tenantSubdomainRouter.test.ts`.
 */

// The existing Pages project origin. Fixed at deploy time — pages.dev domains serve the Pages
// project directly and are not zone-routed, so fetching this origin can never re-enter the
// atlastays.com wildcard route.
const PAGES_ORIGIN = "https://atlas-guest-portal.pages.dev";

type WorkerEnv = {
  ATLAS_WORKER_PROXY_SECRET?: string;
  /** Optional QA Cloudflare Pages origin (e.g. https://qa.atlas-guest-portal.pages.dev). Must never be PAGES_ORIGIN. */
  QA_PAGES_ORIGIN?: string;
  /** Optional dev Cloudflare Pages origin (e.g. https://dev.atlas-guest-portal.pages.dev). Must never be PAGES_ORIGIN. */
  DEV_PAGES_ORIGIN?: string;
};

function resolveNonProdOrigin(candidate: string | undefined): string | null {
  const raw = (candidate ?? "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (parsed.origin.toLowerCase() === PAGES_ORIGIN.toLowerCase()) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export default {
  async fetch(request: Request, env?: WorkerEnv): Promise<Response> {
    const incoming = new URL(request.url);
    const publicHost = incoming.host;
    const hostLower = incoming.hostname.toLowerCase();

    // GUEST-203: `www` is not a tenant. Send it to the marketplace apex so the browser and link previews see it.
    if (hostLower === "www.atlastays.com") {
      return Response.redirect(`https://atlastays.com${incoming.pathname}${incoming.search}`, 301);
    }

    // TASK-1040652 / TASK-1040674: Non-production hosts (qa.*, dev.*) must NEVER proxy to the production
    // atlas-guest-portal.pages.dev origin (which serves api.atlaspms.in runtime config and live prod inventory).
    // Route exclusively to the configured non-prod Pages origin, or fail closed with 404.
    const isQaHost = hostLower === "qa.atlastays.com" || hostLower.startsWith("qa.");
    const isDevHost = hostLower === "dev.atlastays.com" || hostLower.startsWith("dev.");
    let targetOrigin = PAGES_ORIGIN;
    if (isQaHost || isDevHost) {
      const nonProdOrigin = resolveNonProdOrigin(isQaHost ? env?.QA_PAGES_ORIGIN : env?.DEV_PAGES_ORIGIN);
      if (!nonProdOrigin) {
        return new Response(
          request.method.toUpperCase() === "HEAD" ? null : "Non-production host is not routed to production origin.",
          {
            status: 404,
            headers: {
              "content-type": "text/plain; charset=utf-8",
              "cache-control": "no-store",
              "x-robots-tag": "noindex, nofollow",
            },
          },
        );
      }
      targetOrigin = nonProdOrigin;
    }

    const originUrl = new URL(incoming.pathname + incoming.search, targetOrigin);

    const headers = new Headers(request.headers);
    headers.delete("host"); // loop guard — never let the public Host reach the origin fetch
    headers.set("X-Forwarded-Host", publicHost);
    headers.set("X-Public-Origin", `${incoming.protocol}//${publicHost}`);
    // TASK-7207 / ADR-0096: provenance for Pages middleware — not a well-known proxy header.
    const proxySecret = (env?.ATLAS_WORKER_PROXY_SECRET ?? "").trim();
    if (proxySecret) {
      headers.set("X-Atlas-Worker-Proxy", proxySecret);
    }

    const method = request.method.toUpperCase();
    // Explicit init instead of the canonical `new Request(originUrl, request)` shortcut:
    // Request-as-init propagation is runtime-dependent (workerd preserves method/body; the
    // undici+jsdom mix under vitest silently drops both), and this Worker must behave
    // identically under the unit-test runtime and in production. Only method/headers/body
    // need to survive the hop — nothing downstream reads `cf`/`signal`.
    const init: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers,
      // Pass 3xx redirects (e.g. /b/{code} short booking link 302s) straight through to the
      // browser instead of following and swallowing them inside the Worker.
      redirect: "manual",
    };
    if (method !== "GET" && method !== "HEAD" && request.body !== null) {
      init.body = request.body;
      init.duplex = "half"; // undici requirement for stream bodies; workerd ignores the key
    }

    const upstream = await fetch(new Request(originUrl.toString(), init), { redirect: "manual" });
    // GUEST-218: HEAD responses must carry identical status/headers with an empty body (null),
    // cancelling any upstream stream so Cloudflare Workers never throws HTTP 500 on HEAD.
    if (method === "HEAD") {
      try {
        await upstream.body?.cancel();
      } catch {
        // ignore stream cancel errors
      }
      return new Response(null, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: upstream.headers,
      });
    }
    return upstream;
  },
};
