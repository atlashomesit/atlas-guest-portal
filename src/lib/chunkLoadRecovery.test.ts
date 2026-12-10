/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi } from "vitest";
import {
  CHUNK_RELOAD_COOLDOWN_MS,
  CHUNK_RELOAD_STORAGE_KEY,
  installChunkLoadRecovery,
  tryChunkRecoveryReload,
} from "./chunkLoadRecovery";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe("PERF-124 chunk load recovery", () => {
  it("first chunk failure reloads once and stamps the tab", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    expect(tryChunkRecoveryReload(storage, reload, 1_000_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(storage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe("1000000");
  });

  it("a second failure inside the cooldown does not reload again", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    tryChunkRecoveryReload(storage, reload, 1_000_000);
    expect(tryChunkRecoveryReload(storage, reload, 1_000_000 + CHUNK_RELOAD_COOLDOWN_MS - 1)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("reloads again once the cooldown has passed", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    tryChunkRecoveryReload(storage, reload, 1_000_000);
    expect(tryChunkRecoveryReload(storage, reload, 1_000_000 + CHUNK_RELOAD_COOLDOWN_MS)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("vite:preloadError listener reloads and cancels the default error", () => {
    const target = new EventTarget() as unknown as Window;
    const reload = vi.fn();
    installChunkLoadRecovery(target, memoryStorage(), reload);
    const event = new Event("vite:preloadError", { cancelable: true });
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
