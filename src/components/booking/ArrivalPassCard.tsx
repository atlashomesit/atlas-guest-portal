import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { useTranslation } from '@/hooks/useTranslation';

type Pass = { passToken: string; expiresAtUtc: string };

const storageKey = (bookingId: string | number) => `atlas.arrivalPass.${bookingId}`;

function readStored(bookingId: string | number): Pass | null {
  try {
    const raw = window.localStorage.getItem(storageKey(bookingId));
    const pass = raw ? (JSON.parse(raw) as Pass) : null;
    return pass && new Date(pass.expiresAtUtc).getTime() > Date.now() ? pass : null;
  } catch {
    return null;
  }
}

/**
 * GUEST-140: the express check-in pass. The server issues it only after online check-in and an ID upload.
 * The last pass is kept on the phone so it still shows with no signal at the door.
 */
export default function ArrivalPassCard({ bookingId, linkToken }: { bookingId: string | number; linkToken: string }) {
  const { t } = useTranslation();
  const [pass, setPass] = useState<Pass | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          buildApiUrl(`/api/guest/bookings/${bookingId}/arrival-pass?t=${encodeURIComponent(linkToken)}`),
          { method: "POST", headers: { Accept: "application/json", ...getApiHeaders() } },
        );
        if (!res.ok) {
          if (res.status === 401 || res.status === 403 || res.status === 404 || res.status === 410) {
            try {
              window.localStorage.removeItem(storageKey(bookingId));
            } catch {
              /* storage blocked */
            }
            if (!cancelled) setPass(null);
            return;
          }
          throw new Error(String(res.status));
        }
        const data = (await res.json()) as { available?: boolean; passToken?: string; expiresAtUtc?: string };
        const next =
          data.available && data.passToken && data.expiresAtUtc
            ? { passToken: data.passToken, expiresAtUtc: data.expiresAtUtc }
            : null;
        try {
          if (next) window.localStorage.setItem(storageKey(bookingId), JSON.stringify(next));
          else window.localStorage.removeItem(storageKey(bookingId));
        } catch {
          /* storage blocked: the pass still shows while online */
        }
        if (!cancelled) setPass(next);
      } catch {
        if (!cancelled) setPass(readStored(bookingId));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookingId, linkToken]);

  if (!pass) return null;

  return (
    <div
      className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5 flex flex-col items-center gap-3"
      data-testid="arrival-pass-card"
    >
      <p className="text-sm font-semibold text-text-primary">{t('sweep.expressCheckInPass')}</p>
      <QRCodeSVG
        value={pass.passToken}
        size={220}
        bgColor="#ffffff"
        fgColor="#0F172A"
        level="M"
        marginSize={2}
        aria-label={t('sweep.expressCheckInPassQrCode')}
      />
      <p className="text-sm text-center text-text-secondary max-w-xs">
        {t('sweep.showThisAtTheDeskThe')}
      </p>
      <button
        type="button"
        className="text-sm underline text-text-secondary min-h-[44px]"
        onClick={() => {
          void navigator.clipboard?.writeText(pass.passToken).then(() => setCopied(true));
        }}
      >
        {copied ? "Code copied" : "Camera not working? Copy the code"}
      </button>
    </div>
  );
}
