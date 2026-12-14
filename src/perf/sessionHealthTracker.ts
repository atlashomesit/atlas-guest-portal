/**
 * PERF-062 & PERF-156: Client-side crash-free guest session telemetry tracker per portal release.
 * Emits anonymous, zero-PII beacons matching PublicSessionHealthController.SessionHealthEventRequest:
 * { portal: 'guest', buildSha, sessionKey, crashed, routePath, errorFingerprint }.
 */

const GUEST_SESSION_KEY_STORAGE = 'atlas_guest_session_health_key';
const GUEST_SESSION_PING_STORAGE = 'atlas_guest_session_health_pinged';

let memorySessionKey: string | null = null;

export interface SessionHealthSnapshot {
  releaseVersion: string;
  sessionId: string;
  crashFree: boolean;
  errorCount: number;
  lastErrorMessage?: string;
}

export interface GuestSessionHealthPayload {
  portal: 'guest';
  buildSha: string;
  sessionKey: string;
  crashed: boolean;
  routePath: string;
  errorFingerprint?: string;
}

export class SessionHealthTracker {
  private errorCount = 0;
  private lastErrorMessage?: string;

  constructor(
    private readonly releaseVersion: string,
    private readonly sessionId: string
  ) {}

  recordUnhandledError(message: string): void {
    this.errorCount += 1;
    this.lastErrorMessage = message.slice(0, 200);
  }

  getSnapshot(): SessionHealthSnapshot {
    return {
      releaseVersion: this.releaseVersion,
      sessionId: this.sessionId,
      crashFree: this.errorCount === 0,
      errorCount: this.errorCount,
      lastErrorMessage: this.lastErrorMessage,
    };
  }
}

export function computeCrashFreeRatePct(snapshots: SessionHealthSnapshot[]): number {
  if (!snapshots.length) return 100;
  const clean = snapshots.filter((s) => s.crashFree).length;
  return Math.round((clean / snapshots.length) * 10000) / 100;
}

export function stripQueryAndHash(route?: string): string {
  const raw = (route ?? '').trim();
  if (!raw) return '/';
  const cleaned = raw.split(/[?#]/)[0]?.trim() || '/';
  return cleaned.slice(0, 200);
}

export function fingerprintGuestError(err: unknown): string {
  const raw =
    err instanceof Error
      ? `${err.name}:${err.message}`
      : String(err ?? 'unknown');
  // Zero-PII scrubbing: redact emails, long digit runs (phones/cards), and bearer-like tokens.
  const scrubbed = raw
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '[redacted-number]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]');
  return scrubbed.slice(0, 160);
}

function generateAnonymousSessionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2, 12);
  return `gs-${Date.now().toString(36)}-${rand}`.slice(0, 64);
}

export function getOrCreateGuestSessionKey(): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(GUEST_SESSION_KEY_STORAGE);
      if (existing && existing.trim().length > 0) {
        return existing.trim().slice(0, 64);
      }
      const created = generateAnonymousSessionKey().slice(0, 64);
      window.sessionStorage.setItem(GUEST_SESSION_KEY_STORAGE, created);
      return created;
    }
  } catch {
    // Fallback to in-memory per-tab key when sessionStorage is restricted.
  }
  if (!memorySessionKey) {
    memorySessionKey = generateAnonymousSessionKey().slice(0, 64);
  }
  return memorySessionKey;
}

function resolveGuestBuildSha(buildSha?: string): string {
  const explicit = (buildSha ?? '').trim();
  if (explicit) return explicit.slice(0, 64);
  const envSha = (
    (import.meta.env?.VITE_BUILD_SHA as string | undefined) ||
    (import.meta.env?.VITE_GIT_SHA as string | undefined) ||
    ''
  ).trim();
  return (envSha || 'dev').slice(0, 64);
}

export function emitGuestSessionHealth(
  apiBaseUrl: string,
  payload: GuestSessionHealthPayload
): boolean {
  const trimmedBase = (apiBaseUrl || '').trim().replace(/\/+$/, '');
  const url = trimmedBase
    ? `${trimmedBase}/api/public/session-health`
    : '/api/public/session-health';
  const body = JSON.stringify(payload);
  try {
    if (typeof fetch === 'function') {
      void fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
      return true;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      return navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
    }
  } catch {
    // Best-effort telemetry; never block guest UI.
  }
  return false;
}

export function reportGuestSessionStartOnce(
  apiBaseUrl: string,
  buildSha?: string,
  routePath: string = typeof window !== 'undefined' ? window.location.pathname : '/'
): boolean {
  const sha = resolveGuestBuildSha(buildSha);
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (window.sessionStorage.getItem(GUEST_SESSION_PING_STORAGE) === sha) {
        return false;
      }
      window.sessionStorage.setItem(GUEST_SESSION_PING_STORAGE, sha);
    }
  } catch {
    // Proceed if sessionStorage is unavailable.
  }

  return emitGuestSessionHealth(apiBaseUrl, {
    portal: 'guest',
    buildSha: sha,
    sessionKey: getOrCreateGuestSessionKey(),
    crashed: false,
    routePath: stripQueryAndHash(routePath),
  });
}

export function reportGuestPortalCrash(
  apiBaseUrl: string,
  error: unknown,
  buildSha?: string,
  routePath: string = typeof window !== 'undefined' ? window.location.pathname : '/'
): boolean {
  const sha = resolveGuestBuildSha(buildSha);
  return emitGuestSessionHealth(apiBaseUrl, {
    portal: 'guest',
    buildSha: sha,
    sessionKey: getOrCreateGuestSessionKey(),
    crashed: true,
    routePath: stripQueryAndHash(routePath),
    errorFingerprint: fingerprintGuestError(error),
  });
}
