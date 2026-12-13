import { buildApiUrl, getApiHeaders } from "../api/client";
import { getCachedGuestAuthState } from "../storage/guestAuthStorage";

const RECENT_KEY = "atlas_recent_listings_v1";
const FAV_KEY = "atlas_favorites_v1";

/** TASK-4515: track if we've synced favorites this session to avoid redundant API calls */
let favoritesSynced = false;
/** MKT-124: track which guest account last synced favorites to prevent cross-guest bleed */
let lastSyncedFavoritesGuestKey: string | null = null;
/** GUEST-009: track if we've synced recently viewed listings this session */
let recentlyViewedSynced = false;
/** Track which guest account last synced recently viewed to prevent cross-guest bleed */
let lastSyncedRecentlyViewedGuestKey: string | null = null;

function resolveGuestKey(authState: ReturnType<typeof getCachedGuestAuthState>): string | null {
  if (!authState) return null;
  if (authState.guestId != null) return `id:${authState.guestId}`;
  if (authState.email?.trim()) return `email:${authState.email.trim().toLowerCase()}`;
  if (authState.token?.trim()) return `tok:${authState.token.trim()}`;
  return null;
}

export type GuestListingHistoryItem = {
  listingId: number;
  path: string;
  name?: string;
  coverPhotoUrl?: string;
  location?: string;
  /** TASK-547: nightly price captured at time of view (optional, for display). */
  pricePerNight?: number;
  viewedAtUtc: string;
};

function safeParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function addRecentlyViewed(item: Omit<GuestListingHistoryItem, "viewedAtUtc">) {
  const parsed = safeParse<GuestListingHistoryItem[]>(localStorage.getItem(RECENT_KEY));
  const list = Array.isArray(parsed) ? parsed : [];
  const next: GuestListingHistoryItem = { ...item, viewedAtUtc: new Date().toISOString() };
  const deduped = [next, ...list.filter((x) => x.listingId !== item.listingId)].slice(0, 24);
  localStorage.setItem(RECENT_KEY, JSON.stringify(deduped));
  try {
    window.dispatchEvent(new CustomEvent("atlas-recently-viewed-changed"));
  } catch {
    /* non-browser */
  }
  // GUEST-009: sync to server if guest is authenticated
  if (getCachedGuestAuthState()?.isAuthenticated) {
    syncRecentlyViewedToServer(deduped).catch(() => { /* non-critical — fire and forget */ });
  }
}

export function getRecentlyViewed(): GuestListingHistoryItem[] {
  const list = safeParse<GuestListingHistoryItem[]>(localStorage.getItem(RECENT_KEY)) ?? [];
  return Array.isArray(list) ? list : [];
}

export function removeRecentlyViewed(listingId: number): void {
  const parsed = safeParse<GuestListingHistoryItem[]>(localStorage.getItem(RECENT_KEY));
  const list = Array.isArray(parsed) ? parsed : [];
  const next = list.filter((x) => x.listingId !== listingId);
  localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  try {
    window.dispatchEvent(new CustomEvent("atlas-recently-viewed-changed"));
  } catch {
    /* non-browser */
  }
  // TASK-103034: delete server-side if guest is authenticated
  if (getCachedGuestAuthState()?.isAuthenticated) {
    fetch(buildApiUrl(`/api/guest/recently-viewed/${listingId}`), {
      method: "DELETE",
      headers: { ...getApiHeaders(), ...guestAuthHeaders() },
    }).catch(() => { /* non-critical — fire and forget */ });
  }
}

export function clearRecentlyViewed(): void {
  try {
    localStorage.removeItem(RECENT_KEY);
    localStorage.removeItem("atlas_recently_viewed");
  } catch {
    /* ignore quota / private mode */
  }
  try {
    window.dispatchEvent(new CustomEvent("atlas-recently-viewed-changed"));
  } catch {
    /* non-browser */
  }
  // TASK-103034: delete server-side if guest is authenticated
  if (getCachedGuestAuthState()?.isAuthenticated) {
    fetch(buildApiUrl("/api/guest/recently-viewed"), {
      method: "DELETE",
      headers: { ...getApiHeaders(), ...guestAuthHeaders() },
    }).catch(() => { /* non-critical — fire and forget */ });
  }
}

export function getFavoriteIds(): number[] {
  const ids = safeParse<number[]>(localStorage.getItem(FAV_KEY)) ?? [];
  return Array.isArray(ids) ? ids.filter((n) => Number.isFinite(n)) : [];
}

export function isFavorite(listingId: number): boolean {
  return getFavoriteIds().includes(listingId);
}

export function toggleFavorite(listingId: number): boolean {
  const ids = new Set(getFavoriteIds());
  const adding = !ids.has(listingId);
  if (adding) ids.add(listingId);
  else ids.delete(listingId);
  const next = Array.from(ids).filter((n) => Number.isFinite(n) && n > 0).slice(0, 200);
  localStorage.setItem(FAV_KEY, JSON.stringify(next));
  try {
    window.dispatchEvent(new CustomEvent("atlas-favorites-changed"));
  } catch {
    /* non-browser */
  }
  // TASK-4515: sync to server if guest is authenticated
  if (getCachedGuestAuthState()?.isAuthenticated) {
    syncFavoritesToServer(next).catch(() => { /* non-critical — fire and forget */ });
  }
  // TASK-1709: persist save to backend if we have the guest's email (from previous booking).
  else if (adding) {
    try {
      const email = localStorage.getItem("atlas_guest_email");
      if (email) {
        const guestName = localStorage.getItem("atlas_guest_name") ?? undefined;
        fetch(buildApiUrl("/api/saved-listings"), {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getApiHeaders() },
          body: JSON.stringify({ guestEmail: email, guestName, listingId }),
        }).catch(() => { /* non-critical — fire and forget */ });
      }
    } catch { /* ignore */ }
  }
  return next.includes(listingId);
}

/** MKT-115 / MKT-124: the account endpoints need the signed-in guest's own token (api headers carry only the tenant). */
export function guestAuthHeaders(tokenOverride?: string | null): Record<string, string> {
  const token = (tokenOverride ?? getCachedGuestAuthState()?.token)?.trim();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** TASK-4515: sync favorite listing IDs to authenticated guest account. */
async function syncFavoritesToServer(favoriteIds: number[]): Promise<void> {
  try {
    const response = await fetch(buildApiUrl("/api/saved-listings/account"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getApiHeaders(), ...guestAuthHeaders() },
      body: JSON.stringify({ favoriteListingIds: favoriteIds }),
    });
    if (!response.ok) {
      console.warn("Failed to sync favorites to server:", response.statusText);
    }
  } catch (err) {
    console.warn("Failed to sync favorites to server:", err);
  }
}

/**
 * TASK-4515 / MKT-124: load favorite listing IDs from server if guest is authenticated (merge server + local).
 * Resets favoritesSynced on non-ok or network errors so transient failures do not wedge sync.
 */
export async function loadFavoritesIfAuthenticated(): Promise<void> {
  const authState = getCachedGuestAuthState();
  if (!authState?.isAuthenticated) return;

  const guestKey = resolveGuestKey(authState);

  // MKT-124: if switching directly to a different guest without an explicit logout, drop the
  // previous guest's local favorites before merging so Guest A's wishlist never bleeds into Guest B.
  if (lastSyncedFavoritesGuestKey && guestKey && lastSyncedFavoritesGuestKey !== guestKey) {
    resetFavoritesSyncOnLogout();
  }

  if (favoritesSynced) return;
  favoritesSynced = true;

  try {
    const response = await fetch(buildApiUrl("/api/saved-listings/account"), {
      headers: { ...getApiHeaders(), ...guestAuthHeaders() },
    });
    if (response.ok) {
      const data = await response.json();
      const rawServerFavorites = Array.isArray(data.favoriteListingIds) ? data.favoriteListingIds : [];
      const serverFavorites = rawServerFavorites.filter(
        (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0,
      );
      const localFavorites = getFavoriteIds().filter((n) => Number.isFinite(n) && n > 0);
      const merged = Array.from(new Set([...serverFavorites, ...localFavorites])).slice(0, 200);
      localStorage.setItem(FAV_KEY, JSON.stringify(merged));
      lastSyncedFavoritesGuestKey = guestKey;
      try {
        window.dispatchEvent(new CustomEvent("atlas-favorites-changed"));
      } catch {
        /* non-browser */
      }
      // MKT-115: push the merged list back when this device knew homes the account did not.
      if (merged.length > serverFavorites.length) {
        await syncFavoritesToServer(merged);
      }
    } else {
      favoritesSynced = false;
      console.warn("Failed to load server favorites:", response.status, response.statusText);
    }
  } catch (err) {
    favoritesSynced = false;
    console.warn("Failed to load server favorites:", err);
  }
}

/** GUEST-009: sync recently viewed listings to server for authenticated guest */
export async function syncRecentlyViewedToServer(items: GuestListingHistoryItem[]): Promise<void> {
  try {
    const payload = {
      items: items.map((x) => ({
        listingId: x.listingId,
        viewedAtUtc: x.viewedAtUtc,
      })),
    };
    const response = await fetch(buildApiUrl("/api/guest/recently-viewed"), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getApiHeaders(), ...guestAuthHeaders() },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      console.warn("Failed to sync recently viewed to server:", response.statusText);
    }
  } catch (err) {
    console.warn("Failed to sync recently viewed to server:", err);
  }
}

/**
 * GUEST-009: load recently viewed listings from server if guest is authenticated.
 * Merges server + local items, deduplicates by listingId (keeping latest timestamp),
 * caps at 24 newest items, updates localStorage, and syncs merged items back to server.
 */
export async function loadRecentlyViewedIfAuthenticated(): Promise<void> {
  const authState = getCachedGuestAuthState();
  if (!authState?.isAuthenticated) return;

  const guestKey = resolveGuestKey(authState);
  if (lastSyncedRecentlyViewedGuestKey && guestKey && lastSyncedRecentlyViewedGuestKey !== guestKey) {
    resetRecentlyViewedOnLogout();
  }

  if (recentlyViewedSynced) return;
  recentlyViewedSynced = true;

  try {
    const response = await fetch(buildApiUrl("/api/guest/recently-viewed"), {
      headers: { ...getApiHeaders(), ...guestAuthHeaders() },
    });
    if (response.ok) {
      const data = await response.json();
      const serverItems = (Array.isArray(data.items) ? data.items : []) as Array<{ listingId: number; viewedAtUtc: string }>;
      const localItems = getRecentlyViewed();

      const localMap = new Map<number, GuestListingHistoryItem>();
      for (const item of localItems) {
        localMap.set(item.listingId, item);
      }

      const mergedMap = new Map<number, GuestListingHistoryItem>();
      for (const s of serverItems) {
        const existing = localMap.get(s.listingId);
        if (existing) {
          const sTime = new Date(s.viewedAtUtc).getTime();
          const lTime = new Date(existing.viewedAtUtc).getTime();
          mergedMap.set(s.listingId, {
            ...existing,
            viewedAtUtc: sTime > lTime ? s.viewedAtUtc : existing.viewedAtUtc,
          });
        } else {
          // TASK-103034: resolve listing's /homes/:propertySlug/:unitSlug path or omit when unresolvable
          const sObj = s as any;
          const resolvedPath = typeof sObj.path === "string" && sObj.path.startsWith("/homes/")
            ? sObj.path
            : (sObj.propertySlug && sObj.unitSlug)
              ? `/homes/${sObj.propertySlug}/${sObj.unitSlug}`
              : null;

          if (resolvedPath) {
            mergedMap.set(s.listingId, {
              listingId: s.listingId,
              path: resolvedPath,
              name: sObj.name,
              coverPhotoUrl: sObj.coverPhotoUrl,
              location: sObj.location,
              pricePerNight: sObj.pricePerNight,
              viewedAtUtc: s.viewedAtUtc,
            });
          }
        }
      }

      for (const l of localItems) {
        if (!mergedMap.has(l.listingId)) {
          mergedMap.set(l.listingId, l);
        }
      }

      const merged = Array.from(mergedMap.values())
        .sort((a, b) => new Date(b.viewedAtUtc).getTime() - new Date(a.viewedAtUtc).getTime())
        .slice(0, 24);

      localStorage.setItem(RECENT_KEY, JSON.stringify(merged));
      lastSyncedRecentlyViewedGuestKey = guestKey;
      try {
        window.dispatchEvent(new CustomEvent("atlas-recently-viewed-changed"));
      } catch {
        /* non-browser */
      }

      if (localItems.length > 0) {
        syncRecentlyViewedToServer(merged).catch(() => {});
      }
    } else {
      recentlyViewedSynced = false;
      console.warn("Failed to load server recently viewed:", response.status, response.statusText);
    }
  } catch (err) {
    recentlyViewedSynced = false;
    console.warn("Failed to load server recently viewed:", err);
  }
}

/**
 * MKT-124: reset local favorites and sync flag on logout so Guest A's saved homes
 * never bleed into Guest B's account on a shared device and the next login re-hydrates.
 */
export function resetFavoritesSyncOnLogout(): void {
  try {
    localStorage.removeItem(FAV_KEY);
  } catch {
    /* ignore */
  }
  favoritesSynced = false;
  lastSyncedFavoritesGuestKey = null;
  try {
    window.dispatchEvent(new CustomEvent("atlas-favorites-changed"));
  } catch {
    /* non-browser */
  }
}

/**
 * TASK-103034: reset local recently-viewed state and sync flag on logout so accounts don't leak history
 */
export function resetRecentlyViewedOnLogout(): void {
  try {
    localStorage.removeItem(RECENT_KEY);
    localStorage.removeItem("atlas_recently_viewed");
  } catch {
    /* ignore */
  }
  recentlyViewedSynced = false;
  lastSyncedRecentlyViewedGuestKey = null;
  favoritesSynced = false; // MKT-115: the next sign-in loads that guest's saved homes
  lastSyncedFavoritesGuestKey = null;
  try {
    window.dispatchEvent(new CustomEvent("atlas-recently-viewed-changed"));
  } catch {
    /* non-browser */
  }
}

/** Reset sync flag for unit testing */
export function _resetRecentlyViewedSyncedForTesting(): void {
  recentlyViewedSynced = false;
  lastSyncedRecentlyViewedGuestKey = null;
}

