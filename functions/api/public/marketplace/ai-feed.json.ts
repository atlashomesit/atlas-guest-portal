interface PagesContext {
  request: Request;
  env: {
    ATLAS_API_BASE_URL?: string;
    VITE_API_BASE_URL?: string;
    API_BASE_URL?: string;
  };
}

/**
 * MKT-126: Cloudflare Pages Function proxying GET /api/public/marketplace/ai-feed.json
 * to Atlas.Api so conversational AI travel assistants get live-rate JSON directly from atlastays.com.
 */
export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const reqUrl = new URL(request.url);
  const apiBase = (env.ATLAS_API_BASE_URL || env.API_BASE_URL || env.VITE_API_BASE_URL || 'https://api.atlaspms.in').replace(/\/+$/, '');

  const upstreamParams = new URLSearchParams();
  for (const key of ['city', 'checkIn', 'checkOut', 'guests', 'limit']) {
    const val = reqUrl.searchParams.get(key)?.trim();
    if (val) upstreamParams.set(key, val);
  }

  const targetUrl = `${apiBase}/api/public/marketplace/ai-feed.json${upstreamParams.toString() ? `?${upstreamParams.toString()}` : ''}`;
  try {
    const upstream = await fetch(targetUrl, { headers: { Accept: 'application/json' } });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': upstream.ok ? 'public, max-age=180' : 'no-store',
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: 'marketplace_ai_feed_unavailable' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}
