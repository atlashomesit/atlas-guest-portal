import { createRoot } from 'react-dom/client'
import './index.css'
import { DEFAULT_THEME, applyLayoutDefaultColorTokens, applyTheme } from './styles/theme'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary'
import ApiConfigGuard from './components/ApiConfigGuard'
import { initMonitoring } from './lib/monitoring'
import { initGuestRumReporter } from './lib/rumReporter'
import { reportGuestPortalCrash, reportGuestSessionStartOnce } from './perf/sessionHealthTracker'
import { installChunkLoadRecovery } from './lib/chunkLoadRecovery'
import { rememberAgentCodeFromLink } from './lib/agentCode'
import { rememberPromoFromLink } from './utils/linkPromo'
import { initAnalytics, initTenantAnalytics } from './utils/analytics'
import { bindMetaPixelConsentListener, initMetaPixel } from './utils/metaPixel'
import { getCurrentLanguage, loadLocale } from './i18n'
import { ThemeProvider } from './theme/ThemeProvider'
import { loadRuntimeConfig, setRuntimeConfig, getApiBaseUrl, isProductionEnvironment } from './runtime-config'
import { getApiHeaders } from './api/client'
import { getTenantSlug, isAtlastaysMarketplaceSurface, isMarketplaceMode, setDomainResolvedSlug, setMarketplaceMode } from './tenant/tenantResolver'
import { validateTenant, resolveFromDomain, getTenantContext, clearTenantContext, SubdomainNotActivatedError, UnknownSubdomainError, type TenantInfo } from './tenant/tenantContext'
import { extractGuideRouteTenantSlug, isGuestLink } from './utils/guestLinkPage'
import { currentUrlTenantInput, isUrlTenantOverridingHost, resolveHonoredUrlTenant, sanitizeUrlTenantSlug } from './tenant/urlTenantGuard'
import { loadUrlTenantChrome } from './tenant/urlTenantBoot'
import TenantLookupRetryScreen from './components/TenantLookupRetryScreen'
import SubdomainNotActivatedScreen from './components/SubdomainNotActivatedScreen'
import UnknownSubdomainScreen from './components/UnknownSubdomainScreen'
import { applyTenantBranding } from './tenant/tenantBranding'
import { ConfigErrorScreen } from './runtime-config/ConfigErrorScreen'
import TenantJsonLd from './components/TenantJsonLd'
// TASK-4903 (ADR-0081): boot-time layout-theme resolution + prefetch. `src/App.tsx` is the
// only other mount point allowed to import `src/themes/registry` (ESLint boundary rule).
import {
  getLayoutThemeDefaultColorTokens,
  loadLayoutTheme,
  resolveColorPresetForLayout,
  resolveLayoutThemeId,
  setCurrentLayoutThemeId,
} from './themes/registry'

// Suppress chrome extension module loading errors in console (non-critical, expected in dev).
// ErrorEvent.message is typed `string` but is nullish for some cross-origin / platform error
// events (Sentry caught a TypeError here on dev). Treat both args as possibly nullish.
const isExtensionModuleError = (message?: string | null, filename?: string | null): boolean =>
  !!(message?.includes("Failed to fetch dynamically imported module") &&
     filename?.includes("chrome-extension://"));

window.addEventListener("error", (event) => {
  if (isExtensionModuleError(event.message, event.filename)) {
    event.preventDefault();
    return;
  }
  try {
    const apiBase = getApiBaseUrl();
    if (apiBase && !(typeof navigator !== 'undefined' && navigator.webdriver)) {
      reportGuestPortalCrash(
        apiBase,
        event.error ?? event.message,
        import.meta.env.VITE_BUILD_SHA as string | undefined,
        window.location.pathname,
      );
    }
  } catch {
    // ignore before runtime config loads
  }
}, true);

window.addEventListener("unhandledrejection", (event) => {
  const message = event.reason?.message || String(event.reason);
  if (isExtensionModuleError(message)) {
    event.preventDefault();
    return;
  }
  try {
    const apiBase = getApiBaseUrl();
    if (apiBase && !(typeof navigator !== 'undefined' && navigator.webdriver)) {
      reportGuestPortalCrash(
        apiBase,
        event.reason,
        import.meta.env.VITE_BUILD_SHA as string | undefined,
        window.location.pathname,
      );
    }
  } catch {
    // ignore before runtime config loads
  }
}, true);

  const rootEl = document.getElementById('root')!
  // PERF-124: a stale-release lazy chunk reloads the tab once (60s cooldown) instead of stranding the guest mid-booking.
installChunkLoadRecovery()

const root = createRoot(rootEl)

  // TASK-7839: keep the inlined HTML boot shell visible until tenant/config resolve.
  // Rendering ConfigLoadingScreen here used to wipe the shell and delay FCP until JS.

/** Enable multi-tenant marketplace UI on atlastays.com apex (homepage + /search). */
function activateMarketplaceSurface(
  tenantKey: string | undefined,
  domainResolved: TenantInfo | null,
): void {
  if (!isAtlastaysMarketplaceSurface()) return
  const key = (tenantKey ?? '').trim().toLowerCase()
  if (
    domainResolved?.isMarketplaceRoot === true ||
    key === 'marketplace' ||
    key === 'marketplace-root'
  ) {
    setMarketplaceMode(true)
  }
}

/**
 * DEV-only layout override (`?layout=coastal`). TASK-4904's server-side `WebsiteThemeId` is the
 * real selection mechanism and there is deliberately no prod-facing layout picker (see the AC7
 * test's own note) — but until TASK-4904 lands there is otherwise NO way to exercise a
 * non-classic layout, or its baked `defaultColorTokens`, in a browser at all. Stripped from
 * production builds by the `import.meta.env.DEV` guard.
 */
const getDevLayoutThemeOverride = (): string | undefined => {
  if (!import.meta.env.DEV || typeof window === 'undefined') return undefined
  return new URLSearchParams(window.location.search).get('layout') ?? undefined
}

const isNonProdSharedHost = (hostname: string): boolean => {
  const h = hostname.trim().toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h.endsWith('.localhost') ||
    h.endsWith('.pages.dev') ||
    h.startsWith('qa.') ||
    h.startsWith('dev.')
  );
};

let bootstrapInFlight = false;

const bootstrapApp = async () => {
  if (bootstrapInFlight) return;
  bootstrapInFlight = true;
  applyTheme(DEFAULT_THEME)
  // PRICE-016: remember the travel agent's code from the agent's link (?agent=CODE), then take it out of the
  // address bar before monitoring / analytics read the URL, so the code is never sent to a third party.
  rememberAgentCodeFromLink()
  // MKTG-027: creator tracked links open the host site with `?promo=CODE` (often on `/`, not a listing page).
  rememberPromoFromLink()
  initMonitoring()
  initGuestRumReporter(
    getApiBaseUrl,
    import.meta.env.VITE_BUILD_SHA as string | undefined,
    () => getTenantContext()?.slug || getTenantSlug(),
  )
  initAnalytics()
  bindMetaPixelConsentListener(() => getTenantContext()?.metaPixelId)
  window.addEventListener('atlas:cookie-consent-changed', () => {
    initAnalytics()
  })

  try {
    const config = await loadRuntimeConfig()
    setRuntimeConfig(config)
    const apiBaseUrl = getApiBaseUrl()
    if (apiBaseUrl && !(typeof navigator !== 'undefined' && navigator.webdriver)) {
      reportGuestSessionStartOnce(
        apiBaseUrl,
        import.meta.env.VITE_BUILD_SHA as string | undefined,
        typeof window !== 'undefined' ? window.location.pathname : '/',
      )
    }
    const hostname = typeof window !== 'undefined' ? window.location.hostname : 'server'
    const envLabel = config.environment || 'unknown'

    if (import.meta.env.DEV) {
      console.info(
        `[startup] host=${hostname} env=${envLabel} apiBaseUrl=${apiBaseUrl}`,
      )
      if (!apiBaseUrl?.trim()) {
        console.error('[Atlas] DEV: apiBaseUrl is not set. Set apiBaseUrl in /.well-known/atlas-runtime-config.json (or runtime config).')
      }
      const headers = getApiHeaders()
      if (!headers['X-Tenant-Slug']) {
        console.warn('[Atlas] DEV: X-Tenant-Slug will not be sent (tenantKey in runtime config or hostname tenant). Tenant-scoped endpoints may return 400.')
      }
    }

    // 1. Try domain-based tenant resolution (white-label + default Atlas domains)
    //    Calls /tenants/from-domain?domain=<hostname> — no auth needed.
    //    Sets the resolved slug so all subsequent API calls use X-Tenant-Slug from context.
    //    TASK-1040769: On public room QR guidebook links (/guide/:tenantSlug/:listingId), resolve
    //    tenant context directly from :tenantSlug rather than binding the shared host's default
    //    (Tenant 1 / 'atlas') context, so Tenant 1 branding/logo/contact can never leak.
    //    STAY-026: On non-production shared hosts with an explicit ?tenant=<slug>, skip the
    //    redundant host-domain /tenants/from-domain wait and resolve that tenant directly; if a
    //    tokenized guest stay link's tenant chrome times out, mount neutrally so /summary renders
    //    hostBrandName immediately without stranding the arriving guest or leaking Atlas branding.
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '';
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const guideRouteSlug = extractGuideRouteTenantSlug(pathname);
    const domain = typeof window !== 'undefined' ? window.location.hostname : '';
    const isTokenizedStayArrival = isGuestLink(pathname, search);
    const rawUrlTenantParam = typeof window !== 'undefined' ? new URLSearchParams(search).get('tenant') : null;
    const directNonProdUrlTenant =
      !guideRouteSlug &&
      !isProductionEnvironment(config.environment) &&
      isNonProdSharedHost(domain)
        ? sanitizeUrlTenantSlug(rawUrlTenantParam)
        : null;
    const retryBootstrap = () => {
      void bootstrapApp();
    };

    let domainResolved = null;
    let urlTenantAlreadyHandled = false;
    if (guideRouteSlug) {
      urlTenantAlreadyHandled = true;
      clearTenantContext();
      setDomainResolvedSlug(guideRouteSlug);
      const guideLoaded = await loadUrlTenantChrome(guideRouteSlug, validateTenant);
      if (guideLoaded !== 'ok') {
        // Keep tenantInfo null rather than falling back to Tenant 1; GuestGuidebookPage fetches
        // /api/public/guide/:tenantSlug/:listingId directly and handles host brand / 404 safely.
        clearTenantContext();
      }
    } else if (directNonProdUrlTenant && directNonProdUrlTenant !== 'marketplace') {
      urlTenantAlreadyHandled = true;
      clearTenantContext();
      setDomainResolvedSlug(directNonProdUrlTenant);
      const loaded = await loadUrlTenantChrome(directNonProdUrlTenant, validateTenant);
      if (loaded !== 'ok') {
        if (loaded === 'failed' && isTokenizedStayArrival) {
          // STAY-026: Stay link /summary carries hostBrandName & stay details — mount neutrally instead of stranding.
          clearTenantContext();
        } else {
          await Promise.race([loadLocale(getCurrentLanguage()).catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);
          root.render(<TenantLookupRetryScreen notFound={loaded === 'not-found'} onRetry={retryBootstrap} />);
          return;
        }
      }
    } else {
      try {
        domainResolved = domain ? await resolveFromDomain(apiBaseUrl, domain) : null;
      } catch (e) {
        // TASK-2642: the subdomain belongs to a tenant without the WEBSITE add-on. Render the
        // brand-neutral "not activated" page and STOP — do not fall back to validateTenant(),
        // which would leak Atlas branding onto a stranger's branded subdomain.
        if (e instanceof SubdomainNotActivatedError) {
          root.render(<SubdomainNotActivatedScreen notTakingBookings={e.notTakingBookings} />);
          return;
        }
        // No tenant owns this <label>.atlastays.com host: stop before the tenantKey fallback below.
        if (e instanceof UnknownSubdomainError) {
          // Capped like the ?tenant= retry screen: a stalled locale download must not keep the page blank.
          await Promise.race([loadLocale(getCurrentLanguage()).catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);
          root.render(<UnknownSubdomainScreen />);
          return;
        }
        throw e;
      }

      if (!domainResolved) {
        // 2. Fall back to runtime config tenantKey (legacy / explicit override)
        const tenantSlug = getTenantSlug({ fallbackSlug: config.tenantKey });
        // Skip validateTenant for "marketplace" — it's not a real tenant, just a flag
        if (tenantSlug && tenantSlug !== 'marketplace') {
          try {
            await validateTenant(tenantSlug);
          } catch (e) {
            if (import.meta.env.DEV) {
              console.warn('[Atlas] Tenant validation failed (dev — continuing):', e);
            } else if (isTokenizedStayArrival) {
              clearTenantContext();
            } else {
              throw e;
            }
          }
        } else if (!import.meta.env.DEV && tenantSlug !== 'marketplace' && !isAtlastaysMarketplaceSurface() && !isTokenizedStayArrival) {
          throw new Error('Tenant could not be resolved. Check /.well-known/atlas-runtime-config.json (tenantKey) or ensure the domain is registered in the Atlas tenant table.');
        }
      }
    }

    // TASK-1040055 / GUEST-174 (tenant isolation + cold-reload hang guard): when an honoured ?tenant=
    // names a tenant other than the host's (non-production shared hosts only), load its chrome with a
    // bounded timeout so a slow /tenants/{slug}/public call can never leave a cold reload blank.
    if (!urlTenantAlreadyHandled) {
      try {
        const urlTenantInput = currentUrlTenantInput();
        if (isUrlTenantOverridingHost(urlTenantInput)) {
          const honored = resolveHonoredUrlTenant(urlTenantInput);
          if (honored) {
            // GUEST-196: a slow or failed lookup must never leave the host tenant's brand or listings on
            // another host's ?tenant= link: show a neutral retry screen and stop (except STAY-026 tokenized
            // stay arrivals on transient timeout, which clear tenantInfo and render host brand from /summary).
            const loaded = await loadUrlTenantChrome(honored, validateTenant);
            if (loaded !== 'ok') {
              if (loaded === 'failed' && isTokenizedStayArrival) {
                clearTenantContext();
                setDomainResolvedSlug(honored);
              } else {
                // The locale preload further down is never reached on this path.
                // Capped: this screen exists for slow connections, so a stalled download must not keep it blank.
                await Promise.race([loadLocale(getCurrentLanguage()).catch(() => {}), new Promise((done) => setTimeout(done, 1500))]);
                root.render(<TenantLookupRetryScreen notFound={loaded === 'not-found'} onRetry={retryBootstrap} />);
                return;
              }
            }
          }
        }
      } catch (e) {
        console.warn('[Atlas] ?tenant= could not be read from the URL:', e);
      }
    }

    activateMarketplaceSurface(config.tenantKey, domainResolved);

    // 3. Apply brand config to DOM (title, primaryColor CSS vars, favicon)
    const resolved = getTenantContext();
    if (isMarketplaceMode() && isAtlastaysMarketplaceSurface()) {
      // Marketplace apex uses Atlas Stays branding from static assets — not a single host tenant.
    } else if (resolved) {
      applyTenantBranding(resolved);
    }
    // TASK-102427: pick up a host-entered GA4 measurement ID (admin settings) now that the
    // tenant is resolved — falls back to build-time VITE_GA_MEASUREMENT_ID when unset.
    // Page_view tracking itself already ships (App.tsx router effect → trackEvent).
    if (resolved?.gaMeasurementId) {
      initTenantAnalytics(resolved.gaMeasurementId);
    }
    if (resolved?.metaPixelId) {
      initMetaPixel(resolved.metaPixelId);
    }

    // TASK-4903 (ADR-0081 D2/D3/D5/D6a): resolve the layout-theme + color-preset axes once
    // tenant resolution completes. `resolved.effectiveThemeId`/`effectiveColorPresetId` are the
    // server-resolved DTO fields (TASK-4904, shipped); an older or partial response that omits them
    // still resolves to "classic"/"default" here. Marketplace apex skips this — it isn't a single resolved tenant and
    // already renders with the boot-time DEFAULT_THEME applied above.
    const effectiveThemeId = resolveLayoutThemeId(getDevLayoutThemeOverride() ?? resolved?.effectiveThemeId)
    setCurrentLayoutThemeId(effectiveThemeId)
    let effectiveColorPreset = DEFAULT_THEME
    if (!(isMarketplaceMode() && isAtlastaysMarketplaceSurface())) {
      // ADR-0081 D5/D6b: install the layout's baked palette FIRST, then let `applyTheme()`
      // arbitrate — a preset this layout curates (D6) overrides the palette; no preset, or
      // one it does not curate, falls back to it. Before this wiring the layouts' authored
      // `defaultColorTokens` were dead data and every non-classic layout silently rendered
      // with classic's coral palette from `default.css`.
      //
      // Deliberately NOT gated on `resolved` being non-null: the palette is a property of the
      // resolved LAYOUT, not of the tenant record. Only the preset lookup below needs a tenant.
      applyLayoutDefaultColorTokens(effectiveThemeId, getLayoutThemeDefaultColorTokens(effectiveThemeId))
      effectiveColorPreset =
        resolveColorPresetForLayout(effectiveThemeId, resolved?.effectiveColorPresetId) ?? DEFAULT_THEME
      applyTheme(effectiveColorPreset)
    }

    // TASK-2400: `/` uses React.lazy (Home or MarketplaceHomepage). Under slow CDN or
    // parallel E2E load, the route chunk can still be loading after domcontentloaded —
    // body text stays tiny (Suspense fallback) and a11y/homepage tests flake. Prefetch
    // the correct root chunk during the intentional boot delay so first paint is ready.
    if (typeof window !== 'undefined') {
      if (isMarketplaceMode() && isAtlastaysMarketplaceSurface()) {
        void import('./pages/MarketplaceHomepage');
      } else {
        // TASK-4903: prefetch the resolved layout theme's package (contains Home) instead
        // of the page file directly — Home now ships inside its theme's chunk.
        void loadLayoutTheme(effectiveThemeId);
      }
    }

    // TASK-7839: do not delay first app render — the HTML boot shell already occupies
    // the reserved navbar/hero slots, so branding applies on this render without a 100ms pause.

    // ThemeProvider is seeded with the boot-resolved preset rather than a bare DEFAULT_THEME:
    // its mount effect re-runs applyTheme(initialTheme), which would otherwise stand the
    // layout's baked palette back up on top of an active color preset.
    // PERF-002: Preload the persisted non-English locale before first render (instant no-op for 'en').
    const activeLang = getCurrentLanguage();
    if (activeLang !== 'en') {
      await loadLocale(activeLang).catch(() => {});
    }

    root.render(
      <ThemeProvider initialTheme={effectiveColorPreset} enableDevSwitcher>
        <ErrorBoundary name="app-shell">
          <TenantJsonLd />
          <ApiConfigGuard>
            <App />
          </ApiConfigGuard>
        </ErrorBoundary>
      </ThemeProvider>,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Runtime config missing/invalid'
    root.render(<ConfigErrorScreen message={message} />);
  } finally {
    bootstrapInFlight = false;
  }
};

bootstrapApp();
