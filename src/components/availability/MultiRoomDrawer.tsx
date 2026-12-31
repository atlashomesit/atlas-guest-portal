import React from 'react';
import type { MultiRoomOption, MultiRoomOptionsResponse } from '@/api/multiRoomClient';
import { useTranslation } from '@/hooks/useTranslation';
import { isHostelDormType } from '@/utils/dormListing';
import type { MultiRoomLine } from './useMultiRoomQuotes';

interface MultiRoomDrawerProps {
  open: boolean;
  onClose: () => void;
  anchorListingName: string;
  anchorGuests: number;
  totalGroupGuests?: number;
  anchorTotal: number;
  options: MultiRoomOptionsResponse | null;
  loading: boolean;
  selectedExtraRooms: MultiRoomOption[];
  onToggleRoom: (room: MultiRoomOption) => void;
  onBookTogether: () => void;
  submitting?: boolean;
  /** GCP-053: the picked rooms cannot hold the party, so nothing can be booked until another room is added. */
  partyTooBig?: boolean;
  /** GCP-052: the first room, priced for the guests who sleep in it. */
  anchorLine?: MultiRoomLine;
  /** GCP-052: each other room, keyed by listing id, priced for the guests it would take. */
  roomLines?: Record<number, MultiRoomLine>;
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

/**
 * HSL-088: Returns the real free bed/guest capacity for a room or dorm option.
 * Uses `availableBeds` from the server's live availability calculation (never over-proposes `maxGuests` for dorms).
 */
export function getRoomFreeCapacity(room: MultiRoomOption): number {
  if (typeof room.availableBeds === 'number' && Number.isFinite(room.availableBeds)) {
    return Math.max(0, Math.floor(room.availableBeds));
  }
  return Math.max(1, Math.floor(room.maxGuests || 1));
}

export function computeSuggestedMultiDormSplit(
  rooms: MultiRoomOption[],
  remainingGuests: number,
  alreadySelectedIds: Set<number>,
  maxAdditionalRooms: number,
): MultiRoomOption[] {
  if (remainingGuests <= 0 || maxAdditionalRooms <= 0) return [];
  // HSL-088: Fill the cheapest available rooms/dorms first, sized strictly by real free beds.
  const sorted = [...rooms]
    .filter((room) => !alreadySelectedIds.has(room.listingId) && getRoomFreeCapacity(room) > 0)
    .sort((a, b) => (a.nightlyRate - b.nightlyRate) || (a.listingId - b.listingId));

  const picked: MultiRoomOption[] = [];
  let left = remainingGuests;
  for (const room of sorted) {
    if (left <= 0 || picked.length >= maxAdditionalRooms) break;
    const freeCap = getRoomFreeCapacity(room);
    if (freeCap <= 0) continue;
    picked.push(room);
    left -= freeCap;
  }
  return picked;
}

export const MultiRoomDrawer: React.FC<MultiRoomDrawerProps> = ({
  open,
  onClose,
  anchorListingName,
  anchorGuests,
  totalGroupGuests,
  anchorTotal,
  options,
  loading,
  selectedExtraRooms,
  onToggleRoom,
  onBookTogether,
  submitting = false,
  partyTooBig = false,
  anchorLine,
  roomLines,
}) => {
  const { t } = useTranslation();
  if (!open) return null;

  const maxRooms = options?.maxRoomsPerBooking ?? 4;
  const selectedCount = 1 + selectedExtraRooms.length;
  const atLimit = selectedCount >= maxRooms;
  const anchorAmount = anchorLine ? anchorLine.amount : anchorTotal;
  const roomAmount = (r: MultiRoomOption): number | null => (roomLines ? roomLines[r.listingId]?.amount ?? null : r.totalStayAmount);
  const pricesMissing = anchorAmount == null || selectedExtraRooms.some((r) => roomAmount(r) == null);
  const combinedTotal = (anchorAmount ?? 0) + selectedExtraRooms.reduce((sum, r) => sum + (roomAmount(r) ?? 0), 0);
  /** "3 guests, ₹X", or why there is no amount. Dorms are sold by the bed. */
  const lineText = (line: MultiRoomLine, isDorm: boolean): string => {
    if (line.amount == null) return t(line.failed ? 'guestCounts.priceNotAvailable' : 'guestCounts.gettingPrice');
    const key = isDorm
      ? line.guests === 1 ? 'guestCounts.bedPriceOne' : 'guestCounts.bedPriceMany'
      : line.guests === 1 ? 'guestCounts.guestPriceOne' : 'guestCounts.guestPriceMany';
    return t(key, { count: line.guests, price: formatInr(line.amount) });
  };
  const extraCapacity = selectedExtraRooms.reduce((sum, r) => sum + getRoomFreeCapacity(r), 0);
  const remainingGroupGuests = totalGroupGuests && totalGroupGuests > anchorGuests
    ? Math.max(0, totalGroupGuests - anchorGuests - extraCapacity)
    : 0;
  const maxSelectableExtraRooms = Math.max(0, maxRooms - 1);
  const totalAvailableCapacity = anchorGuests + (options?.rooms ?? [])
    .map((r) => getRoomFreeCapacity(r))
    .sort((a, b) => b - a)
    .slice(0, maxSelectableExtraRooms)
    .reduce((sum, c) => sum + c, 0);
  const groupCannotBeSeated = Boolean(
    !loading
    && totalGroupGuests != null
    && totalGroupGuests > anchorGuests
    && totalGroupGuests > totalAvailableCapacity,
  );

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal-scrim,90)] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('sweep.addAnotherRoom')}
      data-testid="multi-room-drawer"
    >
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-bg-surface border border-border-subtle shadow-xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border-subtle">
          <div>
            <h3 className="text-base font-semibold text-text-primary">{t('sweep.addAnotherRoom')}</h3>
            <p className="text-xs text-text-secondary">
              {t('sweep.combineUpTo')} {maxRooms} {t('sweep.openRoomsAt')} {options?.propertyName || 'this property'} {t('sweep.inOneCheckout')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-lg text-sm font-medium text-text-secondary hover:bg-bg-muted"
            aria-label={t('common.close')}
            data-testid="multi-room-close"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <div className="rounded-xl border border-brand-primary/40 bg-brand-primary/5 p-3 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-text-primary">{anchorListingName}</p>
              <p className="text-xs text-text-secondary">{t('sweep.primaryRoom')} {anchorGuests} {t('bookingWidget.guest')}{anchorGuests === 1 ? '' : 's'}</p>
              {anchorLine && (
                <p className="text-xs font-semibold text-text-primary" data-testid="multi-room-anchor-line">
                  {lineText(anchorLine, false)}
                </p>
              )}
            </div>
            {!anchorLine && <span className="text-sm font-semibold text-text-primary">{formatInr(anchorTotal)}</span>}
          </div>

          {groupCannotBeSeated && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              data-testid="multi-room-insufficient-capacity"
            >{t('sweep.notEnoughFreeBedsForA', { totalGroupGuests, totalAvailableCapacity })}</div>
          )}

          {totalGroupGuests != null && totalGroupGuests > anchorGuests && !groupCannotBeSeated && (
            <div
              className="rounded-xl border border-border-subtle bg-bg-muted px-3 py-2 text-xs text-text-primary flex items-center justify-between gap-2"
              data-testid="multi-room-group-split-status"
            >
              <span>
                {remainingGroupGuests > 0
                  ? `Group of ${totalGroupGuests}: ${anchorGuests} in primary, select ${remainingGroupGuests} more ${remainingGroupGuests === 1 ? 'bed/spot' : 'beds/spots'} across other dorms or private rooms.`
                  : `Group of ${totalGroupGuests} covered across ${selectedCount} rooms/dorms in one booking & payment.`}
              </span>
              {remainingGroupGuests > 0 && options?.rooms && options.rooms.length > 0 && !atLimit && (
                <button
                  type="button"
                  data-testid="multi-room-auto-split"
                  onClick={() => {
                    const selectedIds = new Set(selectedExtraRooms.map((r) => r.listingId));
                    const maxAdd = Math.max(0, maxRooms - 1 - selectedExtraRooms.length);
                    const suggested = computeSuggestedMultiDormSplit(options.rooms, remainingGroupGuests, selectedIds, maxAdd);
                    suggested.forEach((r) => onToggleRoom(r));
                  }}
                  className="shrink-0 rounded-lg border border-brand-primary px-2.5 py-1 text-xs font-semibold text-brand-primary hover:bg-brand-primary/5"
                >
                  {t('sweep.autoSelectSplit')}
                </button>
              )}
            </div>
          )}

          {loading ? (
            <p className="text-sm text-text-secondary py-4 text-center">{t('sweep.checkingOtherOpenRooms')}</p>
          ) : !options || options.rooms.length === 0 ? (
            <p className="text-sm text-text-secondary py-4 text-center" data-testid="multi-room-empty">
              {t('sweep.noOtherRoomsAreAvailableFor')}
            </p>
          ) : (
            <div className="space-y-2">
              {options.rooms.map((room) => {
                const isSelected = selectedExtraRooms.some((r) => r.listingId === room.listingId);
                const freeCap = getRoomFreeCapacity(room);
                const isDormOption = isHostelDormType(room.accommodationType, room.quantity, room.isDorm);
                const disabled = (!isSelected && atLimit) || freeCap <= 0;
                return (
                  <div
                    key={room.listingId}
                    className="rounded-xl border border-border-subtle p-3 flex items-center justify-between gap-3"
                    data-testid={`multi-room-option-${room.listingId}`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-text-primary truncate">{room.name}</p>
                      <p className="text-xs text-text-secondary">
                        {isDormOption
                          ? `${freeCap} free ${freeCap === 1 ? 'bed' : 'beds'}`
                          : `Up to ${freeCap} guest${freeCap === 1 ? '' : 's'}`}
                        {!roomLines && <> · {formatInr(room.totalStayAmount)} {t('sweep.total')}</>}
                      </p>
                      {roomLines?.[room.listingId] && freeCap > 0 && (
                        <p className="text-xs font-semibold text-text-primary" data-testid={`multi-room-line-${room.listingId}`}>
                          {lineText(roomLines[room.listingId], isDormOption)}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onToggleRoom(room)}
                      data-testid={`multi-room-add-${room.listingId}`}
                      className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold transition ${
                        isSelected
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : disabled
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                            : 'border border-brand-primary text-brand-primary hover:bg-brand-primary/5'
                      }`}
                    >
                      {isSelected ? 'Added ✓' : freeCap <= 0 ? 'Full' : 'Add'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-border-subtle bg-bg-muted flex items-center justify-between gap-3">
          <div className="text-sm">
            <div className="font-semibold text-text-primary" data-testid="multi-room-summary-count">
              {selectedCount} {selectedCount === 1 ? 'room' : 'rooms'} · {pricesMissing ? t('guestCounts.gettingPrice') : formatInr(combinedTotal)}
            </div>
            <div className="text-xs text-text-secondary">
              {groupCannotBeSeated
                ? 'Insufficient free beds for this group size'
                : partyTooBig
                  ? <span data-testid="multi-room-party-too-big">{t('guestCounts.addOneMoreRoom')}</span>
                : selectedCount < 2
                  ? 'Add at least 1 more room to book together'
                  : 'One payment, separate room confirmations'}
            </div>
          </div>
          <button
            type="button"
            disabled={selectedCount < 2 || submitting || groupCannotBeSeated || remainingGroupGuests > 0 || partyTooBig || pricesMissing}
            onClick={onBookTogether}
            data-testid="multi-room-book-together"
            className="min-h-[44px] px-4 rounded-xl bg-brand-primary text-white text-sm font-semibold disabled:opacity-50"
          >
            {submitting ? 'Reserving…' : 'Book these rooms together'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default MultiRoomDrawer;
