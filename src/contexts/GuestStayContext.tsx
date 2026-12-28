import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export interface GuestStayMeta {
  hostBrandName?: string | null;
  hostPhone?: string | null;
  hostEmail?: string | null;
  grievanceOfficerName?: string | null;
}

export interface StoredGuestStayMeta extends GuestStayMeta {
  isStayContext: true;
}

const STAY_PRIVACY_STORAGE_KEY = "atlas:guest-stay-privacy-meta";

function normalizeText(value?: string | null): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeMeta(meta: GuestStayMeta | null | undefined): GuestStayMeta | null {
  if (!meta) return null;
  const hostBrandName = normalizeText(meta.hostBrandName);
  const hostPhone = normalizeText(meta.hostPhone);
  const hostEmail = normalizeText(meta.hostEmail);
  const grievanceOfficerName = normalizeText(meta.grievanceOfficerName);
  if (!hostBrandName && !hostPhone && !hostEmail && !grievanceOfficerName) {
    return null;
  }
  return { hostBrandName, hostPhone, hostEmail, grievanceOfficerName };
}

export function writeStoredGuestStayMeta(meta: GuestStayMeta | null | undefined, markStayContext = true): void {
  if (typeof window === "undefined") return;
  try {
    const clean = normalizeMeta(meta);
    if (!clean && !markStayContext) {
      window.sessionStorage.removeItem(STAY_PRIVACY_STORAGE_KEY);
      return;
    }
    const payload: StoredGuestStayMeta = {
      ...(clean ?? {}),
      isStayContext: true,
    };
    window.sessionStorage.setItem(STAY_PRIVACY_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage restrictions
  }
}

export function readStoredGuestStayMeta(): StoredGuestStayMeta | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STAY_PRIVACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredGuestStayMeta> | null;
    if (!parsed || parsed.isStayContext !== true) return null;
    return {
      hostBrandName: normalizeText(parsed.hostBrandName),
      hostPhone: normalizeText(parsed.hostPhone),
      hostEmail: normalizeText(parsed.hostEmail),
      grievanceOfficerName: normalizeText(parsed.grievanceOfficerName),
      isStayContext: true,
    };
  } catch {
    return null;
  }
}

export function clearStoredGuestStayMeta(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STAY_PRIVACY_STORAGE_KEY);
  } catch {
    // ignore storage restrictions
  }
}

interface GuestStayContextValue {
  stayMeta: GuestStayMeta | null;
  setStayMeta: (meta: GuestStayMeta | null) => void;
}

export const GuestStayContext = createContext<GuestStayContextValue>({
  stayMeta: null,
  setStayMeta: () => {},
});

function sameMeta(a: GuestStayMeta | null, b: GuestStayMeta | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    (a.hostBrandName ?? null) === (b.hostBrandName ?? null) &&
    (a.hostPhone ?? null) === (b.hostPhone ?? null) &&
    (a.hostEmail ?? null) === (b.hostEmail ?? null) &&
    (a.grievanceOfficerName ?? null) === (b.grievanceOfficerName ?? null)
  );
}

export function GuestStayProvider({
  initialMeta = null,
  children,
}: {
  initialMeta?: GuestStayMeta | null;
  children: React.ReactNode;
}) {
  const [stayMeta, setStayMetaState] = useState<GuestStayMeta | null>(() => normalizeMeta(initialMeta));
  const setStayMeta = useCallback((next: GuestStayMeta | null) => {
    const normalized = normalizeMeta(next);
    setStayMetaState((prev) => (sameMeta(prev, normalized) ? prev : normalized));
  }, []);
  const value = useMemo<GuestStayContextValue>(
    () => ({
      stayMeta,
      setStayMeta,
    }),
    [stayMeta, setStayMeta],
  );
  return <GuestStayContext.Provider value={value}>{children}</GuestStayContext.Provider>;
}

export function useGuestStayMeta(): GuestStayMeta | null {
  return useContext(GuestStayContext).stayMeta;
}

export function useSetGuestStayMeta(): (meta: GuestStayMeta | null) => void {
  return useContext(GuestStayContext).setStayMeta;
}

/**
 * Registers the active stay's host brand and contact metadata into GuestStayContext
 * (for CookieConsentBanner & GuestLinkFooter) and optionally sessionStorage (for /privacy handoff).
 */
export function useRegisterGuestStayMeta(
  meta: GuestStayMeta | null | undefined,
  options?: { persistToStorage?: boolean },
): void {
  const setStayMeta = useSetGuestStayMeta();
  const hostBrandName = normalizeText(meta?.hostBrandName);
  const hostPhone = normalizeText(meta?.hostPhone);
  const hostEmail = normalizeText(meta?.hostEmail);
  const grievanceOfficerName = normalizeText(meta?.grievanceOfficerName);
  const persistToStorage = options?.persistToStorage !== false;

  useEffect(() => {
    const next = normalizeMeta({ hostBrandName, hostPhone, hostEmail, grievanceOfficerName });
    if (next) {
      setStayMeta(next);
      if (persistToStorage) {
        writeStoredGuestStayMeta(next, true);
      }
    } else {
      setStayMeta(null);
    }
    return () => {
      setStayMeta(null);
    };
  }, [setStayMeta, hostBrandName, hostPhone, hostEmail, grievanceOfficerName, persistToStorage]);
}
