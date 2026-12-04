interface Env {
  VITE_API_BASE_URL?: string;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  const apiBase = (context.env.VITE_API_BASE_URL || 'https://api.atlaspms.in').replace(/\/+$/, '');
  const slugParam = url.searchParams.get('slug');
  const host = context.request.headers.get('host') || url.hostname;
  const targetUrl = slugParam
    ? `${apiBase}/api/public/llms.txt?slug=${encodeURIComponent(slugParam)}`
    : `${apiBase}/api/public/llms.txt`;

  const resp = await fetch(targetUrl, {
    headers: {
      'X-Forwarded-Host': host,
      Accept: 'text/plain',
    },
  });

  const body = await resp.text();
  return new Response(body, {
    status: resp.status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
