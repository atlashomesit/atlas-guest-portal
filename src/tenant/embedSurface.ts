/**
 * The /embed/* widgets run in an iframe on a HOST's own website but are served from atlastays.com (public/embed.js), so
 * the hostname says "marketplace" when it is not. Every API call from them says `X-Atlas-Surface: embed`, which the API
 * treats as the host's own site. Decided when the document loads too: a widget that routes away from /embed inside its
 * iframe is still the host's widget.
 */
const onEmbedPath = (): boolean =>
  typeof window !== 'undefined' && (window.location?.pathname ?? '').startsWith('/embed/');

const loadedAsEmbed = onEmbedPath();

export const isEmbedSurface = (): boolean => loadedAsEmbed || onEmbedPath();

export const embedSurfaceHeaders = (): Record<string, string> =>
  isEmbedSurface() ? { 'X-Atlas-Surface': 'embed' } : {};
