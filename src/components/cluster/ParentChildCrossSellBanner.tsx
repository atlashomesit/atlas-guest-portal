import React from 'react';
import type { ClusterChildrenAvailability } from '@/api/clusterChildrenClient';
import { useTranslation } from '@/hooks/useTranslation';

export interface ChildRoomPreview {
  id: string | number;
  name: string;
  price?: number | null;
  maxGuests?: number | null;
  /** Child page with the searched dates prefilled. */
  href?: string;
}

export interface ParentChildCrossSellBannerProps {
  isParentCluster?: boolean;
  isUnavailable?: boolean;
  parentName?: string;
  /** CLU-011: the real cause + free Child rooms from the public cluster-children-availability read. */
  availability?: ClusterChildrenAvailability | null;
  checkIn?: string | null;
  checkOut?: string | null;
  guests?: number | null;
  /** Route segment of the Child page: `/homes/{propertySlug}/{listingId}`. */
  propertySlug?: string;
  onSelectChildRoom?: (room: ChildRoomPreview) => void;
  /** CLU-038: optional multi-room selection controls when parent cluster has 2+ free rooms */
  multiRoomEnabled?: boolean;
  selectedRoomIds?: number[];
  onToggleRoom?: (room: ChildRoomPreview) => void;
  onBookSelectedTogether?: () => void;
  /** GCP-053: the picked rooms cannot hold the party. */
  partyTooBig?: boolean;
  /** HSL-029: When true, render hostel dorm wording instead of whole-villa wording. */
  isHostelWholeRoom?: boolean;
  className?: string;
}

/** CLU-011: role/type come from the API payload only - never guessed from the listing name. */
// eslint-disable-next-line react-refresh/only-export-components -- co-located cluster helper
export function isParentListing(listing: {
  isParentCluster?: boolean;
  clusterRole?: string | null;
  accommodationType?: string | null;
}): boolean {
  if (listing.isParentCluster) return true;
  const role = (listing.clusterRole || '').toUpperCase();
  if (role === 'PARENT') return true;
  const acc = (listing.accommodationType || '').toLowerCase();
  return acc === 'clusterparent' || acc === 'whole_villa_parent';
}

/** `/homes/{propertySlug}/{childId}?checkIn=yyyy-MM-dd&checkOut=yyyy-MM-dd&guests=N` (params optional). */
// eslint-disable-next-line react-refresh/only-export-components -- co-located cluster helper
export function buildChildRoomHref(
  propertySlug: string | undefined,
  childId: number,
  checkIn?: string | null,
  checkOut?: string | null,
  guests?: number | null,
  maxGuests?: number | null,
): string {
  const base = `/homes/${propertySlug || 'atlas-homes'}/${childId}`;
  const params = new URLSearchParams();
  if (checkIn && checkOut) {
    params.set('checkIn', checkIn);
    params.set('checkOut', checkOut);
  }
  if (typeof guests === 'number' && Number.isFinite(guests) && guests > 0) {
    const clamped =
      typeof maxGuests === 'number' && Number.isFinite(maxGuests) && maxGuests > 0
        ? Math.min(Math.floor(guests), Math.floor(maxGuests))
        : Math.floor(guests);
    params.set('guests', String(clamped));
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export const ParentChildCrossSellBanner: React.FC<ParentChildCrossSellBannerProps> = ({
  isParentCluster = true,
  isUnavailable = true,
  parentName,
  availability,
  checkIn,
  checkOut,
  guests,
  propertySlug,
  onSelectChildRoom,
  multiRoomEnabled = false,
  selectedRoomIds = [],
  onToggleRoom,
  onBookSelectedTogether,
  partyTooBig = false,
  isHostelWholeRoom = false,
  className = '',
}) => {
  const { t } = useTranslation();
  // Only claim something about the rooms when the API says some Children are booked AND some are free.
  // Parent itself booked/blocked, nothing booked, or no free Child -> no cross-sell at all.
  if (!isParentCluster || !isUnavailable || !availability) return null;
  if (availability.cause !== 'ChildrenBooked' || availability.freeChildren.length === 0) return null;

  const booked = availability.unavailableChildren;
  const free = availability.freeChildren.length;
  const total = availability.totalChildren || booked + free;
  const rooms: ChildRoomPreview[] = availability.freeChildren.map((c) => ({
    id: c.listingId,
    name: c.name,
    price: c.nightlyRate,
    maxGuests: c.maxGuests ?? null,
    href: buildChildRoomHref(propertySlug, c.listingId, checkIn, checkOut, guests, c.maxGuests),
  }));

  const requestedGuests = typeof guests === 'number' && Number.isFinite(guests) ? Math.floor(guests) : 0;
  let combinationHint: string | null = null;
  if (requestedGuests > 2 && rooms.length >= 2) {
    const withCapacity = rooms.filter((r) => typeof r.maxGuests === 'number' && r.maxGuests > 0);
    const totalCap = withCapacity.reduce((acc, r) => acc + (r.maxGuests || 0), 0);
    if (totalCap >= requestedGuests) {
      const sorted = [...withCapacity].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
      let cap = 0;
      let count = 0;
      let sumPrice = 0;
      let allPriced = true;
      for (const r of sorted) {
        cap += r.maxGuests || 0;
        count += 1;
        if (typeof r.price === 'number') {
          sumPrice += r.price;
        } else {
          allPriced = false;
        }
        if (cap >= requestedGuests) break;
      }
      if (count >= 2) {
        combinationHint = allPriced
          ? `Need space for ${requestedGuests} guests? Combine ${count} open rooms from ₹${sumPrice.toLocaleString('en-IN')}/night`
          : `Need space for ${requestedGuests} guests? Combine ${count} open rooms`;
      }
    }
  }

  return (
    <div
      className={`rounded-xl border-2 border-indigo-200 bg-indigo-50/80 p-4 text-indigo-950 shadow-sm space-y-3 ${className}`}
      data-testid="cluster-parent-child-cross-sell"
      role="status"
    >
      <div className="flex items-start gap-3">
        <div className="text-2xl flex-shrink-0" aria-hidden="true">
          {isHostelWholeRoom ? '🛏️' : '🏡'}
        </div>
        <div className="space-y-1 flex-1">
          <h4 className="text-sm font-bold text-indigo-900 leading-snug" data-testid="cluster-cross-sell-headline">
            {isHostelWholeRoom
              ? 'Not free on these dates because some beds are booked.'
              : `The whole villa is taken because ${booked} room${booked === 1 ? ' is' : 's are'} booked, but ${free} ${free === 1 ? 'is' : 'are'} free.`}
          </h4>
          <p className="text-xs text-indigo-800 leading-relaxed" data-testid="cluster-cross-sell-count">
            {isHostelWholeRoom
              ? `Beds are still free in the shared dorm${parentName ? ` at ${parentName}` : ''}.`
              : `${free} of ${total} rooms ${free === 1 ? 'is' : 'are'} free on these dates${parentName ? ` at ${parentName}` : ''}.`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2">
        {rooms.map((room) => (
          <div
            key={room.id}
            className="flex items-center justify-between gap-2 overflow-hidden p-2.5 rounded-lg border border-indigo-200 bg-white/90 text-xs shadow-2xs"
            data-testid={`child-room-card-${room.id}`}
          >
            <div className="min-w-0 flex-1 pr-1">
              <p className="font-semibold text-slate-800 truncate">{room.name}</p>
              {room.price != null && (
                <p className="text-indigo-700 font-medium">₹{room.price.toLocaleString('en-IN')}/night</p>
              )}
              {typeof room.maxGuests === 'number' && room.maxGuests > 0 && (
                <p className="text-slate-600">{t('sweep.upTo')} {room.maxGuests} {room.maxGuests === 1 ? 'guest' : 'guests'}</p>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {multiRoomEnabled && rooms.length >= 2 && onToggleRoom && (
                <button
                  type="button"
                  onClick={() => onToggleRoom(room)}
                  data-testid={`add-child-room-${room.id}`}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    selectedRoomIds.includes(Number(room.id))
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'border border-indigo-600 text-indigo-700 hover:bg-indigo-50'
                  }`}
                >
                  {selectedRoomIds.includes(Number(room.id)) ? 'Added' : 'Add'}
                </button>
              )}
              <a
                href={room.href}
                aria-label={t('sweep.view3', { name: room.name })}
                onClick={(e) => {
                  if (onSelectChildRoom) {
                    e.preventDefault();
                    onSelectChildRoom(room);
                  }
                }}
                data-testid={`select-child-room-${room.id}`}
                className="flex-shrink-0 whitespace-nowrap rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 transition"
              >
                {t('sweep.viewRoom2')}
              </a>
            </div>
          </div>
        ))}
      </div>

      {combinationHint && (
        <p className="text-xs font-medium text-indigo-900" data-testid="cluster-cross-sell-combination">
          {combinationHint}
        </p>
      )}
      {multiRoomEnabled && selectedRoomIds.length >= 2 && onBookSelectedTogether && partyTooBig && (
        <p className="text-xs font-semibold text-indigo-900" role="status" data-testid="cluster-party-too-big">
          {t('guestCounts.addOneMoreRoom')}
        </p>
      )}
      {multiRoomEnabled && selectedRoomIds.length >= 2 && onBookSelectedTogether && (
        <div className="pt-1 flex justify-end">
          <button
            type="button"
            onClick={onBookSelectedTogether}
            disabled={partyTooBig}
            data-testid="cluster-book-rooms-together"
            className="min-h-[44px] rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition"
          >{t('sweep.bookTheseRoomsTogether', { length: selectedRoomIds.length })}</button>
        </div>
      )}
    </div>
  );
};

export default ParentChildCrossSellBanner;
