interface PagesContext {
  request: Request;
  env?: {
    ATLAS_API_BASE_URL?: string;
    API_BASE_URL?: string;
    VITE_API_BASE_URL?: string;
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
  const runtimeEnv = env ?? {};
  const reqUrl = new URL(request.url);
  const host = normalizeForwardedHost(request.headers.get('x-forwarded-host') || reqUrl.host);
  const apiBase = (
    runtimeEnv.ATLAS_API_BASE_URL ||
    runtimeEnv.API_BASE_URL ||
    runtimeEnv.VITE_API_BASE_URL ||
    'https://api.atlaspms.in'
  ).replace(/\/+$/, '');

  const explicitTenantSlug = reqUrl.searchParams.get('tenantSlug')?.trim() || null;
  const explicitSlug = reqUrl.searchParams.get('slug')?.trim() || null;
  const effectiveSlug = explicitTenantSlug || explicitSlug || deriveSubdomainSlug(host);

  const forwardParams = new URLSearchParams(reqUrl.searchParams);
  if (effectiveSlug && !explicitTenantSlug && !explicitSlug) {
    forwardParams.set('tenantSlug', effectiveSlug);
  }

  const queryString = forwardParams.toString();
  const targetUrl = queryString
    ? `${apiBase}/api/public/availability?${queryString}`
    : `${apiBase}/api/public/availability`;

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
    const responseHeaders: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
    };
    if (upstream.status === 200) {
      responseHeaders['Cache-Control'] = 'public, max-age=60';
    }
    return new Response(body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return new Response(JSON.stringify({ error: 'availability_upstream_unavailable' }), {
      status: 502,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
    });
  }
}
