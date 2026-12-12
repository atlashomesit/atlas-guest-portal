/**
 * PERF-049: Guest-portal Real User Monitoring (RUM) Web Vitals reporter.
 * Collects LCP, INP, CLS, FCP, and TTFB via native PerformanceObserver and posts
 * to /api/public/web-vitals with portal="guest" using fetch(..., { keepalive: true }).
 */

export type DeviceClass = 'mobile' | 'tablet' | 'desktop';
export type NetworkType = '2g' | '3g' | '4g' | 'wifi' | 'unknown';

export interface SlowResourceSample {
  name: string;
  initiatorType: string;
  durationMs: number;
  transferSize: number;
}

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
  deviceClass?: DeviceClass;
  networkType?: NetworkType;
  slowestResources?: SlowResourceSample[];
  thirdPartyScripts?: { url: string; transferSize: number; durationMs: number }[];
}

export function detectDeviceClass(
  width: number = typeof window !== 'undefined' ? window.innerWidth : 1280,
): DeviceClass {
  if (width < 600) return 'mobile';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

export function detectNetworkType(): NetworkType {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { connection?: { effectiveType?: string; type?: string } })
      : undefined;
  // PERF-166: Check connection.type === 'wifi' before effectiveType === '4g'.
  const connType = nav?.connection?.type?.toLowerCase();
  if (connType === 'wifi') return 'wifi';
  const eff = nav?.connection?.effectiveType?.toLowerCase();
  if (eff === 'slow-2g' || eff === '2g') return '2g';
  if (eff === '3g') return '3g';
  if (eff === '4g') return '4g';
  return 'unknown';
}

/** PERF-165: Collect slowest script/image resources with transferSize bytes (query strings stripped). */
export function collectSlowestResources(limit = 5): SlowResourceSample[] {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') {
    return [];
  }
  const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  return entries
    .filter((e) => e.initiatorType === 'script' || e.initiatorType === 'img')
    .map((e) => ({
      name: e.name.split('?')[0].split('#')[0],
      initiatorType: e.initiatorType,
      durationMs: Math.round(e.duration),
      transferSize:
        typeof e.transferSize === 'number' && Number.isFinite(e.transferSize)
          ? Math.max(0, Math.round(e.transferSize))
          : 0,
    }))
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, limit);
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
  // PERF-166: Ensure wire payload always carries deviceClass and networkType so guest Ops segments never default to unknown/unknown.
  const wirePayload: GuestWebVitalPayload = {
    ...payload,
    deviceClass: payload.deviceClass ?? detectDeviceClass(),
    networkType: payload.networkType ?? detectNetworkType(),
  };
  try {
    void fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(wirePayload),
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
    const slowestResources = collectSlowestResources();
    const payload = buildGuestWebVitalPayload(
      {
        ...metrics,
        deviceClass: detectDeviceClass(),
        networkType: detectNetworkType(),
        ...(slowestResources.length ? { slowestResources } : {}),
        ...(thirdPartyScripts.length ? { thirdPartyScripts } : {}),
      },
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
