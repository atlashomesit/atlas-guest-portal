import { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '../api/client';

/**
 * HSL-127 / HSL-130: Fetches the tenant's public hostel booking-engine setting
 * so SearchAvailabilityWidget honors skipGuestCountInInitialSearch across all themes.
 */
export function useHostelSkipGuestCount(propertyId?: number): boolean {
  const [skip, setSkip] = useState(false);

  useEffect(() => {
    if (typeof fetch !== 'function') return;
    let cancelled = false;
    const path =
      propertyId && propertyId > 0
        ? `/api/public/hostel/properties/${propertyId}/booking-engine-settings`
        : '/api/public/hostel/booking-engine-settings';
    fetch(buildApiUrl(path), { headers: { Accept: 'application/json', ...getApiHeaders() } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { skipGuestCountInInitialSearch?: boolean } | null) => {
        if (!cancelled && typeof data?.skipGuestCountInInitialSearch === 'boolean') {
          setSkip(data.skipGuestCountInInitialSearch);
        }
      })
      .catch(() => {
        // Optional setting: default false on network failure.
      });
    return () => {
      cancelled = true;
    };
  }, [propertyId]);

  return skip;
}
