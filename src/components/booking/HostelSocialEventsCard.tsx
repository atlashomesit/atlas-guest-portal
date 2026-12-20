import React, { useEffect, useState } from 'react';
import {
  fetchYourBookingHostelEvents,
  rsvpYourBookingHostelEvent,
  type YourBookingHostelEvent,
} from '@/api/yourBookingClient';
import { useTranslation } from '@/i18n';

export interface HostelSocialEventsCardProps {
  token: string;
}

/**
 * HSL-136: Upcoming hostel social events card with 1-tap RSVP ("I'm in" / "Cancel RSVP")
 * mounted on YourBookingPage.tsx.
 */
export const HostelSocialEventsCard: React.FC<HostelSocialEventsCardProps> = ({ token }) => {
  const { t } = useTranslation();
  const [events, setEvents] = useState<YourBookingHostelEvent[]>([]);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cleanToken = token.trim();
    if (!cleanToken) return;
    let cancelled = false;
    void fetchYourBookingHostelEvents(cleanToken).then((list) => {
      if (!cancelled) setEvents(list);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (events.length === 0) return null;

  const handleToggleRsvp = async (evt: YourBookingHostelEvent) => {
    if (busyEventId) return;
    setBusyEventId(evt.id);
    setError(null);
    const nextAttending = !evt.myRsvp;
    const outcome = await rsvpYourBookingHostelEvent(token, evt.id, nextAttending);
    setBusyEventId(null);
    if (!outcome.ok) {
      setError(t('w4d3.hostelEventsSaveError'));
      return;
    }
    setEvents((prev) =>
      prev.map((item) =>
        item.id === evt.id
          ? {
              ...item,
              myRsvp: outcome.attending ?? nextAttending,
              rsvpCount: typeof outcome.rsvpCount === 'number' ? outcome.rsvpCount : item.rsvpCount,
            }
          : item,
      ),
    );
  };

  return (
    <section
      data-testid="your-booking-hostel-events-card"
      className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1 space-y-3"
    >
      <h2 className="text-base font-semibold text-text-primary">{t('w4d3.hostelEventsTitle')}</h2>
      <div className="space-y-3">
        {events.map((evt) => (
          <div
            key={evt.id}
            data-testid={`hostel-event-${evt.id}`}
            className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-bg-page p-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-text-primary">{evt.title}</p>
                {evt.isRecurring && (
                  <span className="rounded-full bg-brand-primary/10 px-2 py-0.5 text-[11px] font-medium text-brand-primary">
                    {t('w4d3.hostelEventsRecurring')}
                  </span>
                )}
              </div>
              <p className="text-xs text-text-secondary">
                {[evt.eventDate, evt.startTimeIst, evt.location].filter(Boolean).join(' · ')}
              </p>
              {evt.notes && <p className="text-xs text-text-muted">{evt.notes}</p>}
              <p className="text-xs font-medium text-text-secondary" data-testid={`hostel-event-count-${evt.id}`}>
                {t('w4d3.hostelEventsRsvpCount', { count: evt.rsvpCount })}
              </p>
            </div>
            <button
              type="button"
              disabled={busyEventId !== null}
              onClick={() => void handleToggleRsvp(evt)}
              data-testid={`hostel-event-rsvp-btn-${evt.id}`}
              className={`min-h-[44px] shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                evt.myRsvp
                  ? 'border border-border-subtle bg-bg-surface text-text-primary hover:bg-bg-subtle'
                  : 'bg-brand-primary text-white hover:opacity-90'
              }`}
            >
              {evt.myRsvp ? t('w4d3.hostelEventsCancelRsvp') : t('w4d3.hostelEventsImIn')}
            </button>
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" data-testid="hostel-events-error" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
};

export default HostelSocialEventsCard;
