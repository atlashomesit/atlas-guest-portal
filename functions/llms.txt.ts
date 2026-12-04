/**
 * BNB-076: Serve plain-text /llms.txt directly on the host's domain
 * instead of falling through to SPA index.html.
 */
export const onRequestGet: PagesFunction<{ API_BASE_URL?: string }> = async (context) => {
  const url = new URL(context.request.url);
  const host = context.request.headers.get("host") || url.hostname;
  const apiBase = (context.env?.API_BASE_URL || "https://api.atlaspms.in").replace(/\/+$/, "");

  const slugParam = url.searchParams.get("slug");
  const targetUrl = slugParam
    ? `${apiBase}/api/public/llms.txt?slug=${encodeURIComponent(slugParam)}`
    : `${apiBase}/api/public/llms.txt`;

  try {
    const res = await fetch(targetUrl, {
      headers: {
        "X-Forwarded-Host": host,
        Accept: "text/plain",
      },
    });
    if (res.ok) {
      const body = await res.text();
      return new Response(body, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
        },
      });
    }
  } catch {
    // Fall through to minimal plain-text response
  }

  return new Response(`# ${host}\nLive availability: ${apiBase}/api/public/availability\n`, {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
