interface PagesContext {
  request: Request;
  env: {
    VITE_API_BASE_URL?: string;
    API_BASE_URL?: string;
  };
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const reqUrl = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") || reqUrl.host;
  const apiBase = (env.API_BASE_URL || env.VITE_API_BASE_URL || "https://api.atlaspms.in").replace(/\/+$/, "");

  const slugParam = reqUrl.searchParams.get("slug");
  const targetUrl = slugParam
    ? `${apiBase}/api/public/llms.txt?slug=${encodeURIComponent(slugParam)}`
    : `${apiBase}/api/public/llms.txt`;

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        "X-Forwarded-Host": host,
        Accept: "text/plain",
      },
    });

    if (!upstream.ok) {
      return new Response("Tenant llms.txt not found.", {
        status: upstream.status,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const body = await upstream.text();
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch {
    return new Response("Unable to load llms.txt.", {
      status: 502,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}
