import { useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { useTranslation } from '@/hooks/useTranslation';

export interface LateArrivalInfo {
  receptionCloseTime: string;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  closedNow: boolean;
  acknowledged: boolean;
  arrivalTime?: string | null;
  lateEntryInstructions?: string | null;
}

interface Props {
  info: LateArrivalInfo;
  /** The arrival time typed on the check-in form, "HH:mm" or empty. */
  arrivalTime: string;
  bookingRef: string;
  lastName: string;
  token: string;
}

/** Same rule as the API: past closing, with the small hours counted as the same night. */
export function isAfterClose(eta: string, close: string): boolean {
  if (!/^\d\d:\d\d/.test(eta)) return false;
  return close <= "05:00" ? eta > close && eta <= "05:00" : eta > close || eta < "05:00";
}

/** HSL-106: late guests confirm their arrival time and quiet hours before the entry instructions show. */
export default function LateArrivalPanel({ info, arrivalTime, bookingRef, lastName, token }: Props) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<LateArrivalInfo | null>(null);
  const [eta, setEta] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = saved ?? info;
  const time = eta || arrivalTime || current.arrivalTime || "";
  if (!current.acknowledged && !current.closedNow && !isAfterClose(time, current.receptionCloseTime)) return null;

  const quiet = current.quietHoursStart && current.quietHoursEnd ? ` (${current.quietHoursStart} to ${current.quietHoursEnd})` : "";

  const confirm = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(buildApiUrl(`/api/public/checkin/${encodeURIComponent(bookingRef)}/late-arrival`), {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ lastName: lastName || null, token: token || null, estimatedArrivalTime: time.slice(0, 5), agreeToQuietHours: agreed }),
      });
      if (!res.ok) throw new Error();
      setSaved((await res.json()) as LateArrivalInfo);
    } catch {
      setError(t('sweep.weCouldNotSaveThisPlease'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section data-testid="late-arrival-panel" className="mb-5 rounded-xl border border-border-subtle bg-bg-page p-4 text-left text-sm">
      <h2 className="text-base font-semibold text-text-primary mb-1">{t('sweep.arrivingAfterReceptionCloses')}</h2>
      <p className="text-text-secondary mb-3">{t('sweep.receptionClosesAt', { receptionCloseTime: current.receptionCloseTime })}</p>
      {current.acknowledged ? (
        <p className="whitespace-pre-line text-text-primary">
          {current.lateEntryInstructions || "Your host has your arrival time. Call them for entry."}
        </p>
      ) : (
        <>
          <label htmlFor="late-arrival-time" className="block font-medium text-text-primary mb-1">{t('sweep.yourArrivalTime')}</label>
          <input id="late-arrival-time" type="time" value={time.slice(0, 5)} onChange={(e) => setEta(e.target.value)}
            className="w-full min-h-11 rounded-lg border border-border-subtle px-4 py-2.5 mb-3" />
          <label className="flex min-h-11 items-center gap-3 text-text-primary">
            <input type="checkbox" className="h-5 w-5" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            {t('sweep.iAgreeToQuietHours')}{quiet}
          </label>
          {error && <p role="alert" className="mb-2 text-red-600">{error}</p>}
          <button type="button" disabled={!agreed || !time || busy} onClick={() => void confirm()}
            className="mt-2 w-full min-h-11 rounded-lg bg-brand-primary px-4 py-2.5 font-semibold text-white disabled:opacity-50">
            {t('sweep.confirmAndShowEntryInstructions')}
          </button>
        </>
      )}
    </section>
  );
}
