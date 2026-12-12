import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import SEO from "../components/SEO";
import PoweredByAtlasLink from "../components/PoweredByAtlasLink";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { isMarketplaceMode } from "../tenant/tenantResolver";
import { getPoweredBySlug } from "../tenant/poweredByAtlas";
import { toSafeRedirectUrl } from "../utils/safeUrl";

export interface RepeatGuestPassPayload {
  hostBrand: string;
  propertyName: string;
  guestFirstName?: string | null;
  discountLabel: string;
  promoCode: string;
  validUntilUtc?: string | null;
  directBookingUrl: string;
}

type PassState =
  | { kind: "loading" }
  | { kind: "ok"; data: RepeatGuestPassPayload }
  | { kind: "invalid" }
  | { kind: "error" };

function formatExpiry(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * BNB-122: Two-tap post-checkout repeat-guest direct rebook pass (/repeat-pass/:token).
 * Displays the host's brand, personal repeat-guest discount & promo code, and a 1-tap
 * "Book Direct with Discount" CTA that opens the host's direct booking engine with the
 * promo code and guest contact pre-applied.
 */
export default function RepeatGuestPassPage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<PassState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    const trimmed = (token ?? "").trim();
    if (!trimmed) {
      setState({ kind: "invalid" });
      return () => {};
    }

    setState({ kind: "loading" });
    const headers = isMarketplaceMode() ? {} : getApiHeaders();
    void fetch(buildApiUrl(`/api/public/repeat-pass/${encodeURIComponent(trimmed)}`), { headers })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 404 || res.status === 410) {
          setState({ kind: "invalid" });
          return;
        }
        if (!res.ok) {
          setState({ kind: "error" });
          return;
        }
        const data = (await res.json()) as RepeatGuestPassPayload;
        const safeUrl = data && typeof data.directBookingUrl === "string"
          ? toSafeRedirectUrl(data.directBookingUrl)
          : null;
        if (!data || !safeUrl || !data.promoCode) {
          setState({ kind: "invalid" });
          return;
        }
        setState({ kind: "ok", data: { ...data, directBookingUrl: safeUrl } });
      })
      .catch(() => {
        if (!cancelled) setState({ kind: "error" });
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-bg-page px-4 py-10">
      <SEO title="Personal Book-Direct Pass" robots="noindex, nofollow" />
      <div className="mx-auto max-w-md space-y-5">
        {state.kind === "loading" && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center text-sm text-text-secondary">
            Loading your personal Book-Direct pass…
          </div>
        )}

        {state.kind === "invalid" && (
          <div
            data-testid="repeat-pass-invalid"
            role="alert"
            className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center space-y-2"
          >
            <h1 className="text-xl font-bold text-text-primary">This pass link is no longer valid</h1>
            <p className="text-sm text-text-secondary">
              Your repeat-guest pass may have expired or been used. Please contact your host for a fresh link.
            </p>
          </div>
        )}

        {state.kind === "error" && (
          <div
            data-testid="repeat-pass-error"
            role="alert"
            className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center space-y-2"
          >
            <h1 className="text-xl font-bold text-text-primary">Could not load your pass right now</h1>
            <p className="text-sm text-text-secondary">Please refresh the page in a moment.</p>
          </div>
        )}

        {state.kind === "ok" && (
          <section
            data-testid="repeat-pass-card"
            className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1 space-y-5"
          >
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand">
                {state.data.hostBrand}
              </p>
              <h1 className="text-2xl font-bold text-text-primary">
                {state.data.guestFirstName
                  ? `Welcome back, ${state.data.guestFirstName}!`
                  : "Your personal Book-Direct pass"}
              </h1>
              <p className="text-sm text-text-secondary">
                Save on your next stay at <strong className="text-text-primary">{state.data.propertyName}</strong>.
              </p>
            </div>

            <div className="rounded-xl border border-dashed border-brand/40 bg-brand/5 p-4 space-y-2 text-center">
              <p className="text-base font-bold text-text-primary">{state.data.discountLabel}</p>
              <p className="text-xs text-text-secondary">Personal code (applied automatically)</p>
              <p
                data-testid="repeat-pass-promo-code"
                className="font-mono text-lg font-bold tracking-widest text-brand"
              >
                {state.data.promoCode}
              </p>
              {formatExpiry(state.data.validUntilUtc) && (
                <p className="text-xs text-text-muted">
                  Valid until {formatExpiry(state.data.validUntilUtc)}
                </p>
              )}
            </div>

            <a
              data-testid="repeat-pass-book-cta"
              href={state.data.directBookingUrl}
              className="flex w-full min-h-[48px] items-center justify-center rounded-xl bg-brand-primary px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90"
            >
              Book Direct with Discount
            </a>
          </section>
        )}

        <p className="pt-2 text-center text-xs text-text-muted">
          <PoweredByAtlasLink slug={getPoweredBySlug()} medium="repeat-pass" className="underline-offset-2 hover:underline" />
        </p>
      </div>
    </div>
  );
}
