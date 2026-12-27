import React, { useEffect, useState } from 'react';

export interface HostReadinessBadgeDto {
  code?: string;
  label?: string;
  description?: string;
}

/**
 * HENG-012-FIX: Merge hydrated listing-detail badge fields without letting an omitted
 * (`undefined`) `isGuestReadyHost` from GET /listings/{id} clobber an already-loaded `true` badge.
 */
export function mergeHydratedGuestReadyBadge(
  prev: { isGuestReadyHost?: boolean; engagementBadge?: HostReadinessBadgeDto | null },
  detail: { isGuestReadyHost?: unknown; engagementBadge?: unknown },
): { isGuestReadyHost?: boolean; engagementBadge?: HostReadinessBadgeDto | null } {
  const updates: { isGuestReadyHost?: boolean; engagementBadge?: HostReadinessBadgeDto | null } = {};
  const rawBadge =
    detail.engagementBadge && typeof detail.engagementBadge === 'object'
      ? (detail.engagementBadge as HostReadinessBadgeDto)
      : null;

  if (typeof detail.isGuestReadyHost === 'boolean') {
    if (detail.isGuestReadyHost !== Boolean(prev.isGuestReadyHost)) {
      updates.isGuestReadyHost = detail.isGuestReadyHost;
    }
  } else if (rawBadge && !prev.isGuestReadyHost) {
    updates.isGuestReadyHost = true;
  }

  if (rawBadge && !prev.engagementBadge) {
    updates.engagementBadge = rawBadge;
  }

  return updates;
}

export interface GuestReadyHostBadgeProps {
  earned?: boolean;
  badge?: HostReadinessBadgeDto | null;
  compact?: boolean;
}

const DEFAULT_LABEL = 'Guest-Ready Host';
const DEFAULT_DESCRIPTION =
  'Verified property setup, online checkout ready, and active host communication.';

/**
 * HENG-015 (Row 12): White-label-safe guest-visible host readiness badge.
 * Never mentions any platform brand word so it is safe on custom host domains as well as marketplace cards.
 */
export const GuestReadyHostBadge: React.FC<GuestReadyHostBadgeProps> = ({
  earned,
  badge,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!earned && !badge) return null;

  const label = badge?.label?.trim() || DEFAULT_LABEL;
  const description = badge?.description?.trim() || DEFAULT_DESCRIPTION;

  return (
    <>
      <button
        type="button"
        data-testid="guest-ready-host-badge"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={`inline-flex items-center gap-1 self-start rounded-full border border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 hover:bg-emerald-100 transition-colors ${
          compact ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-xs min-h-[36px]'
        }`}
        aria-label={`${label} details`}
      >
        <span aria-hidden="true">✓</span>
        <span>{label}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-ready-host-modal-title"
          data-testid="guest-ready-host-details-modal"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-xl text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-900 mb-2">
                  <span aria-hidden="true">✓</span> {label}
                </p>
                <h3 id="guest-ready-host-modal-title" className="text-lg font-bold text-gray-900">
                  Verified booking readiness
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close details"
                onClick={() => setOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full border border-gray-200 text-gray-600 hover:bg-gray-100"
              >
                ✕
              </button>
            </div>

            <p className="mt-2 text-sm text-gray-700">{description}</p>

            <ul className="mt-3 space-y-1.5 text-sm text-gray-800">
              <li>Complete property details, directions, and verified nightly rates</li>
              <li>Instant online payment checkout configured for direct bookings</li>
              <li>Consistent responsiveness to guest messages and reviews</li>
            </ul>

            <div className="mt-4">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full min-h-[44px] rounded-xl bg-black text-white text-sm font-semibold hover:bg-neutral-800"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default GuestReadyHostBadge;
