import React, { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { useTranslation } from '@/hooks/useTranslation';

interface UnitChoice {
  label: string;
  note?: string | null;
}

interface Props {
  listingId: number;
  /** yyyy-MM-dd; nothing is offered until both dates are chosen. */
  checkIn: string | null;
  checkOut: string | null;
  tenantSlug?: string | null;
  value: string | null;
  onChange: (label: string | null) => void;
}

/** BNB-105: optional pick of a named room, shown only when the host allows it and a room is free for the dates. */
const RoomChoiceSelector: React.FC<Props> = ({ listingId, checkIn, checkOut, tenantSlug, value, onChange }) => {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<{ key: string; choices: UnitChoice[] }>({ key: "", choices: [] });
  const key = checkIn && checkOut && listingId > 0 ? `${listingId}:${checkIn}:${checkOut}` : "";

  useEffect(() => {
    if (!key) return;
    let live = true;
    const url = buildApiUrl(
      `/availability/listing-availability?listingId=${listingId}&startDate=${checkIn}&months=1&checkIn=${checkIn}&checkOut=${checkOut}`,
    );
    fetch(url, { headers: getApiHeaders(tenantSlug) })
      .then(async (res) => (res.ok ? ((await res.json()) as { unitChoices?: UnitChoice[] | null }) : null))
      .catch(() => null)
      .then((data) => {
        if (live) setLoaded({ key, choices: data?.unitChoices ?? [] });
      });
    return () => {
      live = false;
    };
  }, [key, listingId, checkIn, checkOut, tenantSlug]);

  const choices = key && loaded.key === key ? loaded.choices : [];
  // A room picked for other dates may not be free for these ones.
  const stale = value != null && loaded.key === key && !choices.some((c) => c.label === value);
  useEffect(() => {
    if (stale) onChange(null);
  }, [stale, onChange]);

  if (choices.length === 0) return null;

  return (
    <fieldset className="my-3 min-w-0 space-y-2" data-testid="room-choice-selector">
      <legend className="text-sm font-semibold text-text-primary">{t('sweep.chooseYourRoomOptional')}</legend>
      {[{ label: "", note: "We pick a room for you" }, ...choices].map((choice) => {
        const selected = (value ?? "") === choice.label;
        return (
          <label
            key={choice.label || "any"}
            className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 ${selected ? "border-brand-primary bg-brand-primary/5" : "border-border-subtle"}`}
          >
            <input
              type="radio"
              name={`room-choice-${listingId}`}
              className="mt-1"
              checked={selected}
              onChange={() => onChange(choice.label || null)}
            />
            <span className="min-w-0 break-words">
              <span className="block text-sm font-medium text-text-primary">{choice.label || "Any room"}</span>
              {choice.note && <span className="block text-xs text-text-secondary">{choice.note}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
};

export default RoomChoiceSelector;
