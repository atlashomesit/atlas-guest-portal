interface PagesContext {
  request: Request;
  params?: {
    token?: string | string[];
  };
  env: {
    ATLAS_API_BASE_URL?: string;
    VITE_API_BASE_URL?: string;
    API_BASE_URL?: string;
  };
}

function extractReceiptToken(context: PagesContext): string {
  const paramToken = context.params?.token;
  if (typeof paramToken === 'string' && paramToken.trim().length > 0) {
    return paramToken.trim();
  }
  if (Array.isArray(paramToken) && typeof paramToken[0] === 'string' && paramToken[0].trim().length > 0) {
    return paramToken[0].trim();
  }
  const pathname = new URL(context.request.url).pathname;
  const prefix = '/api/public/pos-receipt/';
  const idx = pathname.toLowerCase().indexOf(prefix);
  if (idx >= 0) {
    const rawSegment = pathname.slice(idx + prefix.length).replace(/\/+$/, '');
    if (rawSegment.length > 0 && !rawSegment.includes('/')) {
      try {
        return decodeURIComponent(rawSegment).trim();
      } catch {
        return rawSegment.trim();
      }
    }
  }
  return '';
}

/**
 * STAY-004: Cloudflare Pages Function proxying GET /api/public/pos-receipt/:token on host
 * domains directly to Atlas.Api so white-label POS receipt links render the signed HTML bill
 * instead of the SPA _redirects HTML, without sending X-Tenant-Slug.
 */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const token = extractReceiptToken(context);
  if (!token) {
    return new Response(JSON.stringify({ message: 'This link is not valid any more.' }), {
      status: 404,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const apiBase = (
    env.ATLAS_API_BASE_URL ||
    env.API_BASE_URL ||
    env.VITE_API_BASE_URL ||
    'https://api.atlaspms.in'
  ).replace(/\/+$/, '');

  const targetUrl = `${apiBase}/api/public/pos-receipt/${encodeURIComponent(token)}`;
  const headers: Record<string, string> = {
    Accept: request.headers.get('accept') || 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  };

  try {
    const upstream = await fetch(targetUrl, { headers });
    const body = await upstream.arrayBuffer();
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'pos_receipt_upstream_unavailable' }), {
      status: 502,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}
