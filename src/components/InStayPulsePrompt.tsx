// REV-136: one private "how was your first night?" question on the booking page. The API decides when it shows.
import { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { isMarketplaceMode } from "@/tenant/tenantResolver";
import { useTranslation } from '@/hooks/useTranslation';

export default function InStayPulsePrompt({ token }: { token: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const url = buildApiUrl(`/api/public/your-booking/${encodeURIComponent(token)}/pulse`);
  const headers = (): Record<string, string> => (isMarketplaceMode() ? {} : getApiHeaders());

  useEffect(() => {
    let live = true;
    fetch(url, { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && setOpen(j?.canSubmit === true))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps -- headers() is read at call time

  const send = async () => {
    setState("saving");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { ...headers(), "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment }),
      });
      setState(res.ok ? "saved" : "error");
    } catch {
      setState("error");
    }
  };

  if (!open) return null;
  return (
    <section data-testid="in-stay-pulse" className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1">
      {state === "saved" ? (
        <p role="status" className="text-sm text-text-primary">{t('sweep.thankYouYourHostCanSee')}</p>
      ) : (
        <>
          <h2 className="text-lg font-semibold text-text-primary">{t('sweep.howWasYourFirstNight')}</h2>
          <p className="text-sm text-text-secondary">{t('sweep.onlyYourHostSeesThis')}</p>
          <div className="mt-3 flex gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`${n} of 5`}
                aria-pressed={rating === n}
                onClick={() => setRating(n)}
                className={`min-h-[44px] min-w-[44px] rounded-lg border text-sm font-semibold ${rating === n ? "border-brand text-brand" : "border-border-subtle text-text-primary"}`}
              >
                {n}
              </button>
            ))}
          </div>
          <textarea
            aria-label={t('sweep.anythingWeShouldFix')}
            placeholder={t('sweep.anythingWeShouldFixOptional')}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="mt-3 w-full rounded-lg border border-border-subtle bg-bg-surface p-2 text-sm"
          />
          {state === "error" && <p role="alert" className="text-sm text-red-700">{t('sweep.thatDidNotSendPleaseTry')}</p>}
          <button
            type="button"
            disabled={rating === 0 || state === "saving"}
            onClick={() => void send()}
            className="mt-2 min-h-[44px] rounded-lg border border-border-subtle px-4 text-sm font-semibold text-brand disabled:opacity-50"
          >
            {t('sweep.sendToHost')}
          </button>
        </>
      )}
    </section>
  );
}
