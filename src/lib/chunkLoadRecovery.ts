/**
 * PERF-124: a new release replaces the hashed route chunks an open tab still imports, so a lazy
 * import fails with "Failed to fetch dynamically imported module". One automatic reload fixes it.
 * The per-tab sessionStorage stamp allows at most one such reload per 60 seconds, so a genuine
 * asset 404 shows the friendly retry prompt instead of reloading forever.
 */
export const CHUNK_RELOAD_STORAGE_KEY = "atlas:chunk-reload-at";
export const CHUNK_RELOAD_COOLDOWN_MS = 60_000;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** Reloads the page once unless a reload already happened inside the cooldown. Returns true when it reloaded. */
export function tryChunkRecoveryReload(
  storage: StorageLike | undefined = typeof window !== "undefined" ? window.sessionStorage : undefined,
  reload: () => void = () => window.location.reload(),
  now: number = Date.now(),
): boolean {
  let last: number;
  try {
    last = Number(storage?.getItem(CHUNK_RELOAD_STORAGE_KEY)) || 0;
  } catch {
    last = 0;
  }
  if (last > 0 && now - last < CHUNK_RELOAD_COOLDOWN_MS) return false;
  try {
    storage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Storage blocked: still allow this one reload.
  }
  reload();
  return true;
}

/** Vite fires `vite:preloadError` when a preloaded or lazily imported chunk cannot be fetched. */
export function installChunkLoadRecovery(
  target: Window = window,
  storage?: StorageLike,
  reload?: () => void,
): void {
  target.addEventListener("vite:preloadError", (event) => {
    if (tryChunkRecoveryReload(storage ?? window.sessionStorage, reload)) event.preventDefault();
  });
}
