interface PagesContext {
  request: Request;
  env: {
    ATLAS_API_BASE_URL?: string;
    VITE_API_BASE_URL?: string;
    API_BASE_URL?: string;
  };
}

const RESERVED_SUBDOMAINS = new Set(['www', 'app', 'api', 'ops', 'dev', 'qa', 'admin', 'staging']);
const TENANT_SUBDOMAIN_SUFFIXES = ['.atlastays.com', '.atlastay.in'] as const;

function normalizeForwardedHost(rawHost: string): string {
  const firstEntry = rawHost.split(',')[0]?.trim() ?? '';
  return firstEntry.replace(/:\d+$/, '').toLowerCase();
}

function deriveSubdomainSlug(normalizedHost: string): string | null {
  for (const suffix of TENANT_SUBDOMAIN_SUFFIXES) {
    if (normalizedHost.endsWith(suffix)) {
      const candidate = normalizedHost.slice(0, -suffix.length);
      if (candidate && !candidate.includes('.') && !RESERVED_SUBDOMAINS.has(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

/**
 * GUEST-156: Cloudflare Pages Function proxying GET /api/public/availability on host domains
 * directly to Atlas.Api so AI crawlers receive JSON instead of SPA _redirects HTML.
 */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const reqUrl = new URL(request.url);
  const host = normalizeForwardedHost(request.headers.get('x-forwarded-host') || reqUrl.host);
  const apiBase = (env.ATLAS_API_BASE_URL || env.API_BASE_URL || env.VITE_API_BASE_URL || 'https://api.atlaspms.in').replace(/\/+$/, '');

  const explicitSlug = reqUrl.searchParams.get('tenantSlug')?.trim() || reqUrl.searchParams.get('slug')?.trim() || null;
  const effectiveSlug = explicitSlug || deriveSubdomainSlug(host);

  const upstreamParams = new URLSearchParams();
  if (effectiveSlug) upstreamParams.set('tenantSlug', effectiveSlug);
  const checkIn = reqUrl.searchParams.get('checkIn')?.trim();
  const checkOut = reqUrl.searchParams.get('checkOut')?.trim();
  if (checkIn) upstreamParams.set('checkIn', checkIn);
  if (checkOut) upstreamParams.set('checkOut', checkOut);

  const targetUrl = `${apiBase}/api/public/availability${upstreamParams.toString() ? `?${upstreamParams.toString()}` : ''}`;
  const headers: Record<string, string> = {
    'X-Forwarded-Host': host,
    Accept: 'application/json',
  };
  if (effectiveSlug) {
    headers['X-Tenant-Slug'] = effectiveSlug;
  }

  try {
    const upstream = await fetch(targetUrl, { headers });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': upstream.ok ? 'public, max-age=60' : 'no-store',
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'availability_upstream_unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}
