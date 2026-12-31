import React, { useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText, serverReason } from "@/utils/serverReason";

export interface RegisterExtraGuestCardProps {
  bookingId: string | number;
  bookingToken?: string | null;
}

export const RegisterExtraGuestCard: React.FC<RegisterExtraGuestCardProps> = ({
  bookingId,
  bookingToken,
}) => {
  const { t } = useTranslation();
  const [guestType, setGuestType] = useState<"daytime_visitor" | "overnight_guest">("daytime_visitor");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [visitWindow, setVisitWindow] = useState("");
  const [idDocumentRef, setIdDocumentRef] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      setError(t('sweep.pleaseEnterTheGuestSFull'));
      return;
    }
    setSubmitting(true);
    setError(null);
    setResultMessage(null);
    try {
      const qs = bookingToken ? `?token=${encodeURIComponent(bookingToken)}` : "";
      const res = await fetch(buildApiUrl(`/api/public/bookings/${bookingId}/guests/register${qs}`), {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          guestType,
          name: name.trim(),
          phone: phone.trim(),
          visitWindow: guestType === "daytime_visitor" ? visitWindow.trim() || undefined : undefined,
          idDocumentRef: idDocumentRef.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(serverReason(body) ?? t('sweep.couldNotRegisterGuest'));
      }
      const fee = typeof body?.extraGuestFeeInr === "number" ? body.extraGuestFeeInr : 0;
      setResultMessage(
        fee > 0
          ? t('sweep.registeredExtraGuestChargeOfIs', { trim: name.trim(), toLocaleString: fee.toLocaleString("en-IN") })
          : t('sweep.hasBeenRegisteredForYourStay', { trim: name.trim() })
      );
      setName("");
      setPhone("");
      setVisitWindow("");
      setIdDocumentRef("");
    } catch (err) {
      setError(guestErrorText(err, t('sweep.couldNotRegisterGuest')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm"
      aria-label={t('sweep.addGuestOrVisitor')}
      data-testid="register-extra-guest-card"
    >
      <h3 data-fold-heading className="text-base font-semibold text-neutral-900">{t('sweep.addGuestOrVisitor')}</h3>
      <p className="mt-1 text-xs text-neutral-600">
        {t('sweep.registerADaytimeVisitorOrAdd')}
      </p>

      <form onSubmit={handleSubmit} className="mt-3 space-y-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setGuestType("daytime_visitor")}
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium ${
              guestType === "daytime_visitor"
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-neutral-300 bg-white text-neutral-700"
            }`}
          >
            {t('sweep.daytimeVisitor')}
          </button>
          <button
            type="button"
            onClick={() => setGuestType("overnight_guest")}
            className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium ${
              guestType === "overnight_guest"
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-neutral-300 bg-white text-neutral-700"
            }`}
          >
            {t('sweep.overnightGuest')}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="extra-guest-name" className="block text-xs font-medium text-neutral-700 mb-1">
              {t('checkout.fullName')}
            </label>
            <input
              id="extra-guest-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('sweep.guestFullName')}
              className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
              required
            />
          </div>
          <div>
            <label htmlFor="extra-guest-phone" className="block text-xs font-medium text-neutral-700 mb-1">
              {t('checkout.phoneNumber')}
            </label>
            <input
              id="extra-guest-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
              required
            />
          </div>
        </div>

        {guestType === "daytime_visitor" && (
          <div>
            <label htmlFor="extra-guest-window" className="block text-xs font-medium text-neutral-700 mb-1">
              {t('sweep.visitWindow')}
            </label>
            <input
              id="extra-guest-window"
              type="text"
              value={visitWindow}
              onChange={(e) => setVisitWindow(e.target.value)}
              placeholder={t('sweep.egVisitWindow')}
              className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
            />
          </div>
        )}

        <div>
          <label htmlFor="extra-guest-id" className="block text-xs font-medium text-neutral-700 mb-1">
            {t('sweep.governmentIdNumberReferenceOptional')}
          </label>
          <input
            id="extra-guest-id"
            type="text"
            value={idDocumentRef}
            onChange={(e) => setIdDocumentRef(e.target.value)}
            placeholder={t('sweep.aadhaarPassportDrivingLicence')}
            className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        )}

        {resultMessage && (
          <p className="rounded-xl bg-emerald-50 p-2.5 text-xs text-emerald-800" data-testid="register-extra-guest-success">
            {resultMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {submitting
            ? "Registering..."
            : guestType === "daytime_visitor"
            ? "Register daytime visitor"
            : "Add overnight guest"}
        </button>
      </form>
    </section>
  );
};

export default RegisterExtraGuestCard;
