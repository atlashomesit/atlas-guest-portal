/**
 * PERF-049: Guest-portal Real User Monitoring (RUM) Web Vitals reporter.
 * Collects LCP, INP, CLS, FCP, and TTFB via native PerformanceObserver and posts
 * to /api/public/web-vitals with portal="guest" using fetch(..., { keepalive: true }).
 */

export interface GuestWebVitalPayload {
  portal: 'guest';
  routePath: string;
  buildSha?: string;
  tenantSlug?: string;
  lcpMs?: number;
  inpMs?: number;
  cls?: number;
  fcpMs?: number;
  ttfbMs?: number;
  thirdPartyScripts?: { url: string; transferSize: number; durationMs: number }[];
}

/** PERF-149: scripts served by someone else (analytics, pixels, payment and chat widgets). Query strings are dropped. */
export function collectThirdPartyScripts(pageHost: string = window.location.hostname, limit = 10) {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return [];
  const firstParty = (host: string) => host === pageHost || /(^|\.)atlas(pms|homestays)\.(in|com)$/.test(host);
  return (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .filter((e) => e.initiatorType === 'script' && !firstParty(new URL(e.name, `https://${pageHost}`).hostname))
    .map((e) => ({ url: e.name.split('?')[0].split('#')[0], transferSize: e.transferSize ?? 0, durationMs: Math.round(e.duration) }))
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, limit);
}

export function buildGuestWebVitalPayload(
  metrics: Partial<Omit<GuestWebVitalPayload, 'portal' | 'routePath'>>,
  routePath: string = typeof window !== 'undefined' ? window.location.pathname : '/',
  buildSha?: string,
  tenantSlug?: string,
): GuestWebVitalPayload {
  const resolvedSha =
    (buildSha ?? (import.meta.env.VITE_BUILD_SHA as string | undefined) ?? '').trim() || undefined;
  const resolvedSlug = (tenantSlug ?? '').trim().toLowerCase() || undefined;
  return {
    portal: 'guest',
    routePath: (routePath || '/').split('?')[0] || '/',
    ...(resolvedSha ? { buildSha: resolvedSha } : {}),
    ...(resolvedSlug ? { tenantSlug: resolvedSlug } : {}),
    ...metrics,
  };
}

export function sendGuestWebVitals(apiBaseUrl: string, payload: GuestWebVitalPayload): void {
  if (!apiBaseUrl || typeof fetch !== 'function') return;
  const base = apiBaseUrl.replace(/\/+$/, '');
  const url = `${base}/api/public/web-vitals`;
  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Non-fatal telemetry
  }
}

export function initGuestRumReporter(
  getApiBase: () => string,
  buildSha?: string,
  getTenantSlug?: () => string | undefined | null,
): () => void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') {
    return () => {};
  }

  const metrics: Partial<Omit<GuestWebVitalPayload, 'portal' | 'routePath'>> = {};
  const observers: PerformanceObserver[] = [];
  let flushed = false;

  const flush = () => {
    if (flushed) return;
    if (
      metrics.lcpMs === undefined &&
      metrics.inpMs === undefined &&
      metrics.cls === undefined &&
      metrics.fcpMs === undefined &&
      metrics.ttfbMs === undefined
    ) {
      return;
    }
    flushed = true;
    const slug = getTenantSlug?.() ?? undefined;
    const thirdPartyScripts = collectThirdPartyScripts();
    const payload = buildGuestWebVitalPayload(
      thirdPartyScripts.length ? { ...metrics, thirdPartyScripts } : metrics,
      window.location.pathname,
      buildSha,
      slug,
    );
    sendGuestWebVitals(getApiBase(), payload);
  };

  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.responseStart > 0) {
      metrics.ttfbMs = Math.round(nav.responseStart);
    }
  } catch {
    // ignore
  }

  const observe = (type: string, cb: (entries: PerformanceEntryList) => void) => {
    try {
      const obs = new PerformanceObserver((list) => cb(list.getEntries()));
      obs.observe({ type, buffered: true } as PerformanceObserverInit);
      observers.push(obs);
    } catch {
      // unsupported entryType
    }
  };

  observe('largest-contentful-paint', (entries) => {
    const last = entries[entries.length - 1];
    if (last) metrics.lcpMs = Math.round(last.startTime);
  });

  observe('paint', (entries) => {
    for (const entry of entries) {
      if (entry.name === 'first-contentful-paint') {
        metrics.fcpMs = Math.round(entry.startTime);
      }
    }
  });

  observe('layout-shift', (entries) => {
    let cls = metrics.cls ?? 0;
    for (const entry of entries as unknown as Array<{ value?: number; hadRecentInput?: boolean }>) {
      if (!entry.hadRecentInput && typeof entry.value === 'number') {
        cls += entry.value;
      }
    }
    metrics.cls = Math.round(cls * 1000) / 1000;
  });

  observe('event', (entries) => {
    for (const entry of entries) {
      if (entry.duration > (metrics.inpMs ?? 0)) {
        metrics.inpMs = Math.round(entry.duration);
      }
    }
  });

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      flush();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange, { once: true });
  window.addEventListener('pagehide', flush, { once: true });

  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', flush);
    for (const obs of observers) {
      try {
        obs.disconnect();
      } catch {
        // ignore
      }
    }
  };
}
