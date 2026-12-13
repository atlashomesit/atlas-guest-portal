import { isMarketplaceHost } from './_lib/tenantSiteMeta';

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

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const reqUrl = new URL(request.url);
  const host = normalizeForwardedHost(request.headers.get('x-forwarded-host') || reqUrl.host);
  const apiBase = (
    env.ATLAS_API_BASE_URL ||
    env.API_BASE_URL ||
    env.VITE_API_BASE_URL ||
    'https://api.atlaspms.in'
  ).replace(/\/+$/, '');

  const explicitSlug = reqUrl.searchParams.get('slug')?.trim() || reqUrl.searchParams.get('tenantSlug')?.trim() || null;
  const scope = reqUrl.searchParams.get('scope')?.trim().toLowerCase() || null;
  const effectiveSlug = explicitSlug || deriveSubdomainSlug(host);
  const isMarketplace = !effectiveSlug && (scope === 'marketplace' || isMarketplaceHost(host));

  const targetUrl = isMarketplace
    ? `${apiBase}/api/public/marketplace/llms.txt`
    : effectiveSlug
      ? `${apiBase}/api/public/llms.txt?slug=${encodeURIComponent(effectiveSlug)}`
      : `${apiBase}/api/public/llms.txt`;

  const headers: Record<string, string> = {
    'X-Forwarded-Host': host,
    Accept: 'text/plain',
  };
  if (effectiveSlug) {
    headers['X-Tenant-Slug'] = effectiveSlug;
  }

  try {
    const upstream = await fetch(targetUrl, { headers });

    if (!upstream.ok) {
      return new Response(isMarketplace ? 'Marketplace llms.txt not found.' : 'Tenant llms.txt not found.', {
        status: upstream.status,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    const body = await upstream.text();
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch {
    return new Response('Unable to load llms.txt.', {
      status: 502,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
