import React, { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';
import { guestErrorText } from '@/utils/serverReason';

/**
 * GUEST-137: a companion's own check-in on their private link. Shows only this guest's slot: no booking lookup,
 * no lead-booker data. The API keeps just the last 4 characters of the ID number.
 */
export interface CompanionIdCheckInProps {
  bookingId: string | number;
  guestToken: string;
}

interface OwnSlot {
  guestName?: string;
  status?: string;
  idDocumentType?: string | null;
}

const ID_TYPES = [
  { value: "aadhaar", get label() { return translate('selfCheckIn.idTypeAadhaar'); } },
  { value: "passport", get label() { return translate('selfCheckIn.idTypePassport'); } },
  { value: "driving_licence", get label() { return translate('sweep.drivingLicence'); } },
  { value: "voter_id", label: "Voter ID" },
  { value: "other", get label() { return translate('sweep.otherGovernmentId'); } },
];

export const CompanionIdCheckIn: React.FC<CompanionIdCheckInProps> = ({ bookingId, guestToken }) => {
  const { t } = useTranslation();
  const url = buildApiUrl(`/api/public/bookings/${bookingId}/guest-checkin-submit?guestToken=${encodeURIComponent(guestToken)}`);
  const [slot, setSlot] = useState<OwnSlot | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [idType, setIdType] = useState(ID_TYPES[0].value);
  const [idNumber, setIdNumber] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(url, { headers: getApiHeaders() });
        if (!active) return;
        if (!res.ok) {
          setInvalid(true);
        } else {
          const data = (await res.json()) as OwnSlot;
          setSlot(data);
          if (data?.idDocumentType) setDone(true);
        }
      } catch {
        if (active) setInvalid(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [url]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idNumber.trim()) {
      setError(t('sweep.pleaseEnterYourIdNumber'));
      return;
    }
    if (!consent) {
      setError(t('sweep.pleaseTickTheBoxToAgree2'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ guestToken, idDocumentType: idType, idDocumentRef: idNumber.trim(), formCSubmitted: false }),
      });
      if (!res.ok) throw new Error("Could not save your details. Please check your link and try again.");
      setSlot((await res.json()) as OwnSlot);
      setIdNumber("");
      setDone(true);
    } catch (err) {
      setError(guestErrorText(err, t('sweep.couldNotSaveYourDetails')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-md p-4" data-testid="companion-id-checkin">
      <h1 className="text-lg font-semibold text-neutral-900">{t('sweep.yourCheckInDetails')}</h1>
      {loading ? (
        <p role="status" className="mt-3 text-sm text-neutral-600">Loading...</p>
      ) : invalid ? (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800" data-testid="companion-id-invalid">
          {t('sweep.thisCheckInLinkIsNot')}
        </p>
      ) : done ? (
        <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" data-testid="companion-id-done">
          {t('sweep.thankYou2')}{slot?.guestName ? `, ${slot.guestName}` : ""}. {t('sweep.yourDetailsAreSaved')}
        </p>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-3">
          {slot?.guestName && <p className="text-sm text-neutral-700">Guest: {slot.guestName}</p>}
          <label className="block text-sm">
            {t('sweep.idType')}
            <select
              className="mt-1 w-full rounded-lg border border-neutral-300 p-2"
              value={idType}
              onChange={(e) => setIdType(e.target.value)}
              data-testid="companion-id-type"
            >
              {ID_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            {t('sweep.idNumber')}
            <input
              className="mt-1 w-full rounded-lg border border-neutral-300 p-2"
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              autoComplete="off"
              data-testid="companion-id-number"
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="companion-id-consent" />
            <span>{t('sweep.iAgreeThatTheHostMay')}</span>
          </label>
          {error && (
            <p className="text-sm text-red-700" role="alert" data-testid="companion-id-error">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            data-testid="companion-id-submit"
          >
            {busy ? "Saving..." : "Save"}
          </button>
        </form>
      )}
    </main>
  );
};

export default CompanionIdCheckIn;
