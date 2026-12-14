import React, { useState } from "react";
import { useTranslation } from '@/hooks/useTranslation';

export interface PrivateCheckInGuestLink {
  guestId: string | number;
  name: string;
  verified: boolean;
  guestToken: string;
}

export interface PrivateGuestCheckInLinksCardProps {
  bookingRef: string | number;
  guests?: PrivateCheckInGuestLink[] | null;
}

export const PrivateGuestCheckInLinksCard: React.FC<PrivateGuestCheckInLinksCardProps> = ({
  bookingRef,
  guests,
}) => {
  const { t } = useTranslation();
  const [copiedId, setCopiedId] = useState<string | number | null>(null);

  if (!Array.isArray(guests) || guests.length === 0) {
    return null;
  }

  const buildLink = (guestToken: string) => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/check-in/${encodeURIComponent(String(bookingRef))}?guestToken=${encodeURIComponent(guestToken)}`;
  };

  const handleCopy = async (g: PrivateCheckInGuestLink) => {
    const url = buildLink(g.guestToken);
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
      setCopiedId(g.guestId);
      setTimeout(() => setCopiedId((prev) => (prev === g.guestId ? null : prev)), 2500);
    } catch {
      setCopiedId(g.guestId);
    }
  };

  return (
    <section
      className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm"
      aria-label={t('sweep.privateGuestCheckInLinks')}
      data-testid="private-checkin-links-card"
    >
      <h3 className="text-base font-semibold text-neutral-900">{t('sweep.individualGuestIdCheckIn')}</h3>
      <p className="mt-1 text-xs text-neutral-600">
        {t('sweep.shareEachAdultSPrivateLink')}
      </p>
      <ul className="mt-3 space-y-2">
        {guests.map((g) => (
          <li
            key={g.guestId}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3 py-2 text-sm"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate font-medium text-neutral-900">{g.name}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  g.verified
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {g.verified ? "Verified" : "Pending"}
              </span>
            </div>
            {!g.verified && (
              <button
                type="button"
                onClick={() => handleCopy(g)}
                className="rounded-lg border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
              >
                {copiedId === g.guestId ? "Link copied" : "Copy private link"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PrivateGuestCheckInLinksCard;
