import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import SEO from "../components/SEO";
import { buildApiUrl } from "../api/client";
import { isSafeShortLinkTargetUrl } from "../../functions/_lib/shortLinkEdge";

/**
 * Thin SPA fallback for `/b/:code` short booking links (used in local dev where Cloudflare Pages
 * Functions do not run; production edge traffic is handled directly by `functions/b/[code].ts`).
 */
export default function ShortBookingLinkFallbackPage() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();

  useEffect(() => {
    const trimmedCode = code?.trim() ?? "";
    if (!trimmedCode || trimmedCode.includes("/")) {
      navigate("/", { replace: true });
      return;
    }

    let cancelled = false;

    async function resolveShortLink() {
      try {
        let apiUrl: string;
        try {
          apiUrl = buildApiUrl(`/api/public/b/${encodeURIComponent(trimmedCode)}`);
        } catch {
          apiUrl = `/api/public/b/${encodeURIComponent(trimmedCode)}`;
        }

        const response = await fetch(apiUrl, {
          headers: {
            Accept: "application/json",
          },
        });

        if (cancelled) return;

        if (!response.ok) {
          navigate("/", { replace: true });
          return;
        }

        const data = (await response.json()) as { targetUrl?: string | null } | null;
        const targetUrl = typeof data?.targetUrl === "string" ? data.targetUrl.trim() : "";

        if (isSafeShortLinkTargetUrl(targetUrl, window.location.host)) {
          window.location.replace(targetUrl);
          return;
        }

        navigate("/", { replace: true });
      } catch {
        if (!cancelled) {
          navigate("/", { replace: true });
        }
      }
    }

    void resolveShortLink();

    return () => {
      cancelled = true;
    };
  }, [code, navigate]);

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="short-booking-link-fallback"
      className="min-h-screen flex items-center justify-center bg-bg-muted px-6"
    >
      <SEO title="Redirecting..." robots="noindex, nofollow" />
      <div className="max-w-md w-full bg-bg-surface shadow-level2 rounded-lg p-8 text-center space-y-4">
        <div className="flex justify-center">
          <div
            className="h-10 w-10 rounded-full border-4 border-border-subtle border-t-primary animate-spin"
            aria-hidden="true"
          />
        </div>
        <p className="text-sm text-text-muted">Opening your stay link…</p>
      </div>
    </div>
  );
}
