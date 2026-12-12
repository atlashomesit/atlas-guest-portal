/**
 * PERF-164: Reusable dynamic-import chunk preloaders for the guest booking funnel
 * (ListingDetail theme chunk, Reserve, GuestDetailsPage, BookingConfirmationPage, SelfCheckIn).
 *
 * Shared with React.lazy in src/App.tsx so chunks can be prefetched quietly during
 * browser idle time or on card/CTA hover/pointer-down without double-loading, strictly
 * respecting Save-Data, 2g/slow-2g connections, and offline status.
 */
type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

type NavigatorWithConnection = Navigator & {
  connection?: NetworkInformationLike;
};

export function isConstrainedNetwork(): boolean {
  if (typeof navigator === "undefined") return false;
  if (navigator.onLine === false) return true;
  const conn = (navigator as NavigatorWithConnection).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  if (conn.effectiveType === "2g" || conn.effectiveType === "slow-2g") return true;
  return false;
}

function createIdempotentLoader<T>(importer: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () => {
    if (!cached) {
      cached = importer().catch((err) => {
        cached = null;
        throw err;
      });
    }
    return cached;
  };
}

let listingDetailImporter: (() => Promise<unknown>) | null = null;
let listingDetailCached: Promise<unknown> | null = null;

/**
 * Called by src/App.tsx (the sole ADR-0081 allowed importer of ./themes/registry) so
 * routePrefetch can preload the active layout theme's ListingDetail chunk without violating
 * the ESLint theme-boundary rule.
 */
export function registerListingDetailPreloader(importer: () => Promise<unknown>): void {
  listingDetailImporter = importer;
  listingDetailCached = null;
}

export function preloadListingDetail(): Promise<unknown> {
  if (!listingDetailImporter) return Promise.resolve(null);
  if (!listingDetailCached) {
    listingDetailCached = listingDetailImporter().catch((err) => {
      listingDetailCached = null;
      throw err;
    });
  }
  return listingDetailCached;
}

export const preloadReserve = createIdempotentLoader(() => import("../pages/Reserve"));
export const preloadGuestDetails = createIdempotentLoader(() => import("../pages/booking/GuestDetailsPage"));
export const preloadSelfCheckIn = createIdempotentLoader(() => import("../pages/SelfCheckIn"));
export const preloadBookingConfirmation = createIdempotentLoader(
  () => import("../pages/BookingConfirmationPage"),
);

const GUEST_ROUTE_PRELOADERS: Array<{ match: (path: string) => boolean; load: () => Promise<unknown> }> = [
  { match: (p) => /^\/book\/[^/]+\/[^/]+\/details\/?$/.test(p), load: preloadGuestDetails },
  {
    match: (p) =>
      p.startsWith("/homes/") ||
      p.startsWith("/properties/") ||
      p.startsWith("/listings/") ||
      p.startsWith("/property_details/"),
    load: preloadListingDetail,
  },
  { match: (p) => p === "/reserve" || p.startsWith("/reserve/"), load: preloadReserve },
  { match: (p) => p === "/self-check-in" || p.startsWith("/self-check-in/"), load: preloadSelfCheckIn },
  {
    match: (p) => p === "/booking-confirmation" || p.startsWith("/booking-confirmation/"),
    load: preloadBookingConfirmation,
  },
];

export function getGuestPreloaderForPath(path: string): (() => Promise<unknown>) | null {
  const normalized = path.split("?")[0].split("#")[0];
  for (const entry of GUEST_ROUTE_PRELOADERS) {
    if (entry.match(normalized)) return entry.load;
  }
  return null;
}

const hoverTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function preloadGuestRouteNow(path: string): void {
  const loader = getGuestPreloaderForPath(path);
  if (!loader || isConstrainedNetwork()) return;
  void loader().catch(() => {
    // Non-fatal: route chunk will load on navigation.
  });
}

export function scheduleGuestRoutePreload(path: string, delayMs = 80): () => void {
  const loader = getGuestPreloaderForPath(path);
  if (!loader || isConstrainedNetwork()) return () => {};

  const existing = hoverTimers.get(path);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    hoverTimers.delete(path);
    void loader().catch(() => {});
  }, delayMs);
  hoverTimers.set(path, timer);

  return () => {
    const active = hoverTimers.get(path);
    if (active === timer) {
      clearTimeout(timer);
      hoverTimers.delete(path);
    }
  };
}

/**
 * Sequentially preloads guest booking-funnel lazy chunks during idle time.
 * Skips when Save-Data is enabled, effectiveType is 2g/slow-2g, or offline.
 */
export function startGuestIdleRoutePrefetch(): () => void {
  if (typeof window === "undefined" || isConstrainedNetwork()) {
    return () => {};
  }

  let cancelled = false;
  const loaders = [
    preloadListingDetail,
    preloadReserve,
    preloadGuestDetails,
    preloadBookingConfirmation,
    preloadSelfCheckIn,
  ];
  let idx = 0;
  let idleHandle: number | null = null;
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  const scheduleNext = () => {
    if (cancelled || idx >= loaders.length || isConstrainedNetwork()) return;
    const run = () => {
      if (cancelled || idx >= loaders.length || isConstrainedNetwork()) return;
      const load = loaders[idx++];
      void load()
        .catch(() => {})
        .finally(() => {
          if (!cancelled && idx < loaders.length) {
            scheduleNext();
          }
        });
    };

    if (typeof window.requestIdleCallback === "function") {
      idleHandle = window.requestIdleCallback(run, { timeout: 3000 });
    } else {
      timeoutHandle = setTimeout(run, 1500);
    }
  };

  scheduleNext();

  return () => {
    cancelled = true;
    if (idleHandle !== null && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(idleHandle);
    }
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
    }
  };
}
