# Atlas Guest Portal — Production Issue Investigation & Resolution Report

- **Date:** December 13, 2026 (02:30 – 03:02 IST)
- **Repository:** `atlas-guest-portal` (`origin/dev`)
- **Baseline commit:** `f14b4274` (`origin/dev` at audit start)
- **Final commit:** `d5f26ca2` (plus report commit)
- **Production Frontend (read-only):** `https://atlastays.com` (HTTP 200)
- **Production API (read-only):** `https://api.atlaspms.in` (`/health` HTTP 200)
- **Execution Mode:** 8-agent autonomous engineering swarm (`ui-ux`, `functional-qa`, `api-integration`, `booking-flow`, `performance`, `security`, `data-integrity`, `qa-regression`) across 4 full audit waves. Every fix was implemented on `dev` with targeted Vitest regression tests, independently reviewed by `qa-regression`, committed separately, and pushed to `origin/dev`.

---

## 1. Executive Summary

| Metric | Result |
|---|---|
| **Total distinct verified findings** | **79** (1× `DATA-003` merged as duplicate of `API-002`; 1× `QA-002` documented guardrail false positive) |
| **Total issues fixed & pushed** | **77** findings across **73 atomic commits** on `origin/dev` |
| **Unresolved / follow-up items** | **2** (1× backend prod deploy gap: `/api/public/listings/{id}/upgrade-waterfall` returned HTTP 401 on live prod; 1× `QA-002` guardrail regex false positive on phone numbers) |
| **Baseline `npm run typecheck`** | **7 errors → 0 errors** (`exit 0`) |
| **Production `npm run build`** | **PASS** (`exit 0`, built in `3.42s`) |
| **Boot JS reduction (`PERF-001` + `PERF-002`)** | **1,746.55 kB → 765.03 kB raw (-981.52 kB, -56.2%)** / **424.63 kB → 221.20 kB gzip (-203.43 kB, -47.9%)** |
| **Area test sweeps green** | `src/api/` 23/23 (119/119), `src/themes/__tests__/` 15/15 (138/138), `src/components/booking/` 42/42 (113/113), `src/utils/` 68/68 (452/452), `src/components/availability/` 38/38 (264/264) = **186 files / 1,086 tests passed** |
| **Push status** | All commits pushed cleanly to `origin/dev` |

---

## 2. Highlights by Severity

### Critical / P0
- **UI-001 (P0):** Tailwind v4 `@theme` in `src/index.css` omitted `--color-bg-page` and `--color-brand`, silently dropping CSS for 37 utility usages across 10 files — including the primary `"Hold the deposit on my card"` CTA on `SecurityDepositPage.tsx:322` (`bg-brand text-white` rendered invisible white-on-white). Fixed in `2c5ed655`.

### High / P1
- **FN-001 (P1):** `PayLinkPage.tsx` updated the instant UPI card CTA label to partial payment amounts while `href`/`qrImageUrl` still encoded the full balance (overcharge risk), and retained stale state when `?instalmentId=` changed. Fixed in `944e7e73`.
- **DATA-001 (P1):** `src/utils/guestHistory.ts` omitted `guestAuthHeaders()` on all 4 `/api/guest/recently-viewed` calls (401 in prod), wedged sync state on failure, and lacked cross-guest bleed & parse guards. Fixed in `47537773`.
- **BKG-001 & BKG-002 (P1):** `GuestDetailsPage.tsx` stale Razorpay order invalidation effect missed `selectedPaymentPlan`, `includeBreakfast`, `bringingPet`, `resolvedBunkPreference`, and `dormGenderKind`; multi-room fallback used `booking.bunkPreference` instead of `resolvedBunkPreference`. Fixed in `3c12c271`.
- **SEC-001 (P1):** `functions/_middleware.ts` interpolated raw `JSON.stringify(...)` into inline JSON-LD `<script>` tags (`</script>` breakout XSS) and used `===` for `ATLAS_WORKER_PROXY_SECRET`. Fixed in `c98c1b99`.
- **API-001 (P1):** `guestAuthProfileClient.ts` called `/api/guest-auth/profile` instead of `/api/guest/auth/profile` and rejected backend `verifiedIdSummary` objects lacking `govtIdType`. Fixed in `78591cfa`.
- **API-002 (P1):** `upgradeWaterfallClient.ts` passed `{ tenantSlug }` object to `getApiHeaders(string)`, throwing `TypeError` silently swallowed by `try/catch`. Fixed in `30d9eb54`.
- **UI-002 (P1):** 6 more missing Tailwind v4 `@theme` tokens (`bg-bg-subtle`, `bg-bg-hover`, `bg-bg-inverse`, `text-text-body`, `text-text-inverse`, `border-border-default`) dropping 27 styles across 8 components. Fixed in `2c5ed655`.
- **PERF-001 (P1):** Catch-all `vendor` chunk in `vite.config.ts` absorbed `swiper`, `pannellum`, `react-date-range`, `phone`, and `motion` (`vendor`: 939.12 → 608.93 kB raw). Fixed in `181d422d`.
- **PERF-002 (P1):** 18 i18n locale JSON files (~722 KB raw) eagerly bundled in entry chunk (`index`: 807.65 → 156.10 kB raw, -80.7%). Fixed in `d10c22db`.
- **FN-004 (P1):** `ClusterQuotePage.tsx` called raw relative `/api/public/quotes/...` URLs (hitting SPA HTML on `atlastays.com` instead of `api.atlaspms.in`) and hung indefinitely when `token` was missing. Fixed in `06156c9d`.
- **FN-005 (P1):** `GuestGuidebook.tsx` videos and `PrivatePromoAndBlendedStayCard.tsx` called bare relative `/api/...` URLs instead of `buildApiUrl()`/`getApiHeaders()`. Fixed in `c4a54360`.
- **DATA-006 (P1):** `BookingPaymentPlanCard.tsx` rendered live `"Pay by UPI"` buttons on `Cancelled` instalments, styled `"Due"` instead of `"Payable"`, and rendered `"Invalid Date IST"` on bad timestamps. Fixed in `4f066487`.
- **DATA-007 (P1):** `StayExtensionCard.tsx` lacked sequence/abort guards on `/extend-quote`, allowing stale date-A quotes to display while charging for date-B. Fixed in `ebbf90ae`.
- **BKG-008 (P1):** `DayUseBookingCard.tsx` lacked double-submit guard, IST `min` date, and stale-state reset on date change. Fixed in `7aaf9af1`.
- **DATA-010 (P1):** `guestPriceEstimate.ts` returned the **18% GST slab** for `NaN`, propagated `NaN`/`Infinity` into checkout totals; `happyHourPricing.ts` evaluated windows in browser local time instead of IST. Fixed in `d1375ce4`.
- **FN-013 (P1):** `QrMenuPage.tsx` lacked double-submit guard on `handlePlaceOrder` (duplicate kitchen orders) and lacked cancel/abort on its 4s order-tracking poll. Fixed in `f698ebe8`.
- **BKG-015 (P1):** `SearchAvailabilityWidget.tsx` used `|| Math.floor(nextGuests * 0.6/0.4)`, turning explicit `children: 0` into `1` and `?guests=3` into `1 adult + 1 child = 2 guests`. Fixed in `3ae4f7c1`.

---

## 3. Performance Improvements

| Optimization | Commit | Before | After | Delta |
|---|---|---|---|---|
| **PERF-001:** Split `carousel`, `panorama`, `datepicker`, `phone`, `motion` from `vendor` | `181d422d` | `939.12 kB` raw / `265.42 kB` gz | `608.93 kB` raw / `175.95 kB` gz | **-330.19 kB (-35.2%) / -89.47 kB (-33.7%)** |
| **PERF-002:** Lazy-load 17 non-English i18n locale JSONs & remove 11k-key boot scan | `d10c22db` | `807.65 kB` raw / `159.36 kB` gz | `156.10 kB` raw / `45.25 kB` gz | **-651.55 kB (-80.7%) / -114.11 kB (-71.6%)** |
| **Combined Boot JS** | `181d422d` + `d10c22db` | `1,746.55 kB` raw / `424.63 kB` gz | `765.03 kB` raw / `221.20 kB` gz | **-981.52 kB (-56.2%) / -203.43 kB (-47.9%)** |
| **PERF-003/006/007:** Cached `Intl.NumberFormat`/`Intl.DateTimeFormat` + memoized `CurrencyContext` | `3c431c24`, `07ef0610`, `a634e53c` | New `Intl` allocation per render/cell | Module-level bounded caches | Eliminated hot-path churn |
| **PERF-004:** Skip no-op `ListingPhotosContext` `Map` updates & memoize `GuestAuthContext` | `eda9f17f` | Root re-render on identical URLs | Referentially stable | Reduced root re-renders |
| **PERF-005/008:** Abort superseded fetches in `usePropertyListings`; 15m TTL cache in `WeatherWidget` | `df4ab55e`, `21f23ded` | Un-aborted races & repeat Open-Meteo fetches | Aborted + cached | Cleaner network & no stale writes |
| **PERF-009:** Parallelize `/listings/public` + `/gift-certificates/config` in `sitemap.xml.ts` | `8163709d` | Sequential waterfall | `Promise.all` with isolated catch | ~50% lower cold TTFB |

---

## 4. Security Findings

All 9 security findings (`SEC-001`–`SEC-009`) plus `BKG-009` are fixed, tested, and pushed to `origin/dev`:

- **SEC-001 (P1):** Escaped `<`, `>`, `\u2028`, `\u2029` in inline JSON-LD `<script>` tags (`functions/_middleware.ts`) + constant-time `ATLAS_WORKER_PROXY_SECRET` comparison (`c98c1b99`).
- **SEC-002 (P2):** Blocked `image/svg+xml` and XML image MIME types on `/img` proxy and added `X-Content-Type-Options: nosniff` + `Content-Security-Policy: default-src 'none'; sandbox` (`37b23e75`).
- **SEC-003 (P2):** Created `src/utils/safeUrl.ts` (`toSafeHttpsUrl`, `toSafeRedirectUrl`) and wired into `PayLinkPage`, `StayExtensionCard`, `DayUseBookingCard`, and `SelfCheckIn` (`edcfef2f`).
- **SEC-004 (P2):** Restricted `isBlockedGuestImageUrl` in `src/utils/guestImageUrl.ts` to `http:`/`https:`/`data:`/`blob:` and raster-only `data:image/*` (`77ad07c7`).
- **SEC-005 (P3):** Hardened `isAllowedIdFile` in `src/utils/idUploadImage.ts` to reject mismatched MIME/extension (`aafdf480`).
- **SEC-006 (P2):** Validated dynamic `payUrl` `<a href>` sinks in `StayExtensionPage`, `PreArrivalExtrasCard`, and `GroupPickupPage` (`b3ff322f`).
- **SEC-007 (P2):** Validated `directBookingUrl`, `googleReviewUrl`/`otaReviewUrl`, and `room.bookingLink` in `RepeatGuestPassPage`, `ReviewSubmitPage`, and `GuestAssistant` (`36f291b6`).
- **SEC-008 (P3):** Added `object-src 'none'; base-uri 'self';` to CSP headers in `public/_headers` (`e8db46cf`).
- **SEC-009 (P2):** XML-escaped `<loc>` entries and used constant-time secret comparison in `functions/sitemap.xml.ts` (`8f4d96e9`).
- **BKG-009 (P2):** Validated `paymentUrl` with `toSafeRedirectUrl` before `window.open()` in `SelfCheckoutCard` (`5f67d7cc`).

**Clean security sweeps verified:** `target="_blank"` reverse-tabnabbing (`rel="noopener noreferrer"`), `window.open` options, `console.*` PII/secret leaks, hardcoded secret scan (0 matches), `functions/api/payment/webhook.ts` constant-time HMAC, `functions/api/public/availability.ts` SSRF safety, `KioskCheckIn.tsx` `?kioskKey=` URL scrubbing, and `urlTenantGuard.ts` fail-closed prod behavior.

---

## 5. Live Production Read-Only Checks

- **`https://atlastays.com`**: HTTP 200; `/sitemap.xml` (200), `/llms.txt?slug=atlas` (200), `/robots.txt` (200).
- **`https://api.atlaspms.in`**: `/health` HTTP 200; **19 public endpoints probed** (read-only GET):
  - **17/19** returned expected status & CORS (`Access-Control-Allow-Origin: https://atlastays.com`).
  - `/api/public/cities` returned raw 6-digit pincodes (`"144022"`, `"403507"`, etc.), `"Pin Code 221005"`, and duplicates (`"Goa"` + `"Goa 403708"`) → mitigated in client via **API-006** (`e01d0243`). Backend cleanup in `PublicCitiesController.DeriveCity` recommended.
  - `/api/public/listings/{id}/upgrade-waterfall` returned **HTTP 401** on live prod (backend endpoint changes on `dev` not yet deployed to prod).
  - `/api/promo-codes/ab-suggest` returned HTTP 404 (handled gracefully by client).

---

## 6. Unresolved / Follow-Up Risks

1. **Backend deployment gap (`upgrade-waterfall` 401):** Live `https://api.atlaspms.in/api/public/listings/{id}/upgrade-waterfall` returned 401 during read-only probing. Ensure the corresponding `atlas-api` release promotes with `atlas-guest-portal` so HTL-129 waterfall upgrades go live end-to-end.
2. **Backend city derivation (`PublicCitiesController.DeriveCity`):** Client-side filtering (`API-006`, `e01d0243`) cleans the destination dropdown immediately, but fixing the source query in `atlas-api` will eliminate invalid pincode entries for all consumers.
3. **Guardrail false positive (`QA-002`):** `scripts/check-listing-id-guardrail.mjs` matches `.replace(/\D/g, '')` on phone-number fields (`data.hostPhone`, `effectiveTenantCtx.whatsappBookingPhone`) in `Homepage_PropertyDetails.tsx:2056,2062`. Safe to narrow the regex/allowlist phone fields in a follow-up chore.

---

## 7. Complete Commit Log (`f14b4274..d5f26ca2`, 73 Commits)

| # | Commit | Summary |
|---|---|---|
| 1 | `944e7e73` | `fix(paylink): hide stale full-amount UPI card on partial payments and reset state on instalment change (FN-001)` |
| 2 | `47537773` | `fix(history): send guest auth headers for recently-viewed sync and guard error/bleed/parse edge cases (DATA-001)` |
| 3 | `d2680b6f` | `fix(become-host): validate all steps before submit after draft reload (FN-002)` |
| 4 | `2c5ed655` | `fix(theme): define missing Tailwind v4 semantic color tokens for brand and surface utilities (UI-001, UI-002)` |
| 5 | `b4f98ab2` | `fix(wishlists): deduplicate/validate imported listing IDs and clamp guest count (DATA-002)` |
| 6 | `78591cfa` | `fix(guest-auth): use /api/guest/auth/profile route and parse backend verifiedIdSummary shape (API-001)` |
| 7 | `c98c1b99` | `fix(security): escape inline JSON-LD scripts and use constant-time proxy secret compare (SEC-001)` |
| 8 | `37b23e75` | `fix(security): block SVG/XML MIME types and add nosniff/sandbox headers on /img proxy (SEC-002)` |
| 9 | `e43a973e` | `fix(favorites): remove unfavorited stay from compareIds and close compare modal below 2 (FN-003)` |
| 10 | `30d9eb54` | `fix(api): pass tenantSlug string to getApiHeaders in upgradeWaterfallClient (API-002)` |
| 11 | `edcfef2f` | `fix(security): validate payment, DigiLocker, and check-in redirect URLs with safeUrl helpers (SEC-003)` |
| 12 | `dacfa7ae` | `fix(ui): add en-IN date formatting, focus rings, themed wrapper, and live regions to StayExtension and PreArrival pages (UI-003)` |
| 13 | `181d422d` | `perf(bundle): split carousel, panorama, datepicker, phone, and motion out of vendor chunk (-35% vendor raw) (PERF-001)` |
| 14 | `77ad07c7` | `fix(security): reject unsafe URL schemes and non-raster data URIs in guestImageUrl (SEC-004)` |
| 15 | `aafdf480` | `fix(security): reject mismatched MIME/extension in ID upload validation (SEC-005)` |
| 16 | `3c12c271` | `fix(booking): invalidate stale Razorpay order on option change and use resolvedBunkPreference for multi-room (BKG-001, BKG-002)` |
| 17 | `1e351de5` | `fix(collect): prevent duplicate verifyCollect POSTs and block zero-amount checkout (BKG-003)` |
| 18 | `7c8dfb6a` | `fix(quickpay): enforce checkOut > checkIn and guard against double submit (BKG-005)` |
| 19 | `7b5cd500` | `fix(dates): handle full ISO inputs, step IST days via Luxon, and anchor timezone formatting at UTC noon (DATA-004)` |
| 20 | `3c431c24` | `perf(currency): cache Intl.NumberFormat instances and memoize CurrencyContext value (PERF-003)` |
| 21 | `06156c9d` | `fix(quotes): use buildApiUrl/getApiHeaders and handle missing/changing tokens in ClusterQuotePage (FN-004)` |
| 22 | `6cbb00c7` | `fix(ui,types): enlarge footer social touch targets and fix gift-cert/poweredByAtlas types (UI-005)` |
| 23 | `43e238af` | `fix(cache): include locale in public listings cache key to prevent cross-locale poisoning (DATA-005)` |
| 24 | `4a514911` | `fix(booking,types): remove duplicate guests property and type primaryGuestAge/partySizeConfirmed (BKG-006)` |
| 25 | `f43a7d0a` | `fix(ui,gift-cert): add SEO/a11y/focus/onError polish and guard double-submit & amountPaise (UI-004, BKG-007)` |
| 26 | `b3ff322f` | `fix(security): validate dynamic payUrl links with toSafeRedirectUrl (SEC-006)` |
| 27 | `c4a54360` | `fix(api): use buildApiUrl/getApiHeaders for guidebook videos and private promo unlock (FN-005)` |
| 28 | `fddbca99` | `fix(chain-search): abort superseded availability fetches and guard stale responses (API-003)` |
| 29 | `d10c22db` | `perf(i18n): lazy-load 17 non-English locales to cut entry bundle by 81% (-651 kB raw) (PERF-002)` |
| 30 | `14b6d55e` | `fix(a11y): add aria-pressed and focus-visible rings to GuestGuidebookLocalArea (UI-006)` |
| 31 | `12a32c10` | `fix(llms): support ATLAS_API_BASE_URL and ?tenantSlug= fallback in llms.txt proxy (API-004)` |
| 32 | `84345474` | `fix(rebooking): reset resolved city/dates/guests when query params change (FN-006)` |
| 33 | `3069a357` | `fix(qr-menu,types): remove unused React import and enlarge language pills to 44px height (UI-007)` |
| 34 | `4f066487` | `fix(payments): hide Pay CTA on Cancelled instalments and align status/date handling (DATA-006)` |
| 35 | `1efa29bf` | `fix(my-data): handle missing/changing token and validate correction submit (FN-007)` |
| 36 | `eda9f17f` | `perf(contexts): skip no-op ListingPhotos map updates and memoize GuestAuthContext value (PERF-004)` |
| 37 | `df4ab55e` | `perf(listings): abort superseded requests in usePropertyListings (PERF-005)` |
| 38 | `c024ea3b` | `fix(navbar): close mobile menu and desktop dropdowns on Escape and navigation (UI-008)` |
| 39 | `ebbf90ae` | `fix(stay-extension): abort superseded /extend-quote requests to prevent price/date race (DATA-007)` |
| 40 | `09301c7b` | `fix(cluster-embed): send tenant headers, abort stale fetches, and handle missing clusterId (API-005)` |
| 41 | `06fe50ad` | `fix(offers): send getApiHeaders() when validating promo codes (FN-008)` |
| 42 | `25cd4d2d` | `fix(a11y): add Escape/backdrop close, radio semantics, 44px targets, and state reset to SaveSearchModal (UI-009)` |
| 43 | `07ef0610` | `perf(i18n): cache Intl DateTimeFormat/NumberFormat instances in i18n helpers (PERF-006)` |
| 44 | `7aaf9af1` | `fix(day-use): add double-submit guard, IST min-date, and clear stale state on date change (BKG-008)` |
| 45 | `5f67d7cc` | `fix(security): validate paymentUrl with toSafeRedirectUrl in SelfCheckoutCard (BKG-009)` |
| 46 | `b0f0c023` | `fix(arrival-pass): clear cached pass on 401/403/404/410 instead of showing revoked pass (BKG-010)` |
| 47 | `8f493fc4` | `fix(cleaner): keep room list visible on single Mark Clean failure and reset state on token change (FN-009)` |
| 48 | `a634e53c` | `perf(intl): cache Intl formatters in formatting/pricing utils and SearchPage (PERF-007)` |
| 49 | `d7a1022a` | `fix(booking-confirmation): format dates in IST with guards and revert mandate opt-in on API failure (DATA-008, BKG-011)` |
| 50 | `b0c63801` | `fix(a11y): improve dialog keyboard close, aria-pressed, labels, and 44px targets (UI-010)` |
| 51 | `36f291b6` | `fix(security): validate external booking and review URLs with safeUrl helpers (SEC-007)` |
| 52 | `22fcdde1` | `fix(recently-viewed): compare rounded rupee delta and format dates in IST with guards (DATA-009)` |
| 53 | `21f23ded` | `perf(weather): abort stale fetches, cache forecasts for 15m, and cache DAY_FORMATTER (PERF-008)` |
| 54 | `e8db46cf` | `fix(security): add object-src 'none' and base-uri 'self' to CSP headers (SEC-008)` |
| 55 | `4e6750a2` | `fix(login): add role=alert error banner, noindex SEO, and themed background (UI-011)` |
| 56 | `d1375ce4` | `fix(pricing): evaluate happy-hour in IST and guard GST/totals against NaN/Infinity (DATA-010)` |
| 57 | `8f4d96e9` | `fix(security): escape XML locs and use constant-time secret compare in sitemap.xml (SEC-009)` |
| 58 | `3e75219a` | `fix(group-pickup): clamp beds to remainingBeds and guard nights against NaN (FN-010)` |
| 59 | `1e6987f1` | `fix(booking): preserve guest floor on child decrement and round pre-arrival extras total (BKG-012, BKG-013)` |
| 60 | `4b2ad6e1` | `fix(a11y,seo): add noindex, role=status/alert, focus rings, and IST dates to share/booking/rules pages (UI-012)` |
| 61 | `e01d0243` | `fix(cities): filter raw pincodes, strip trailing pincodes, and deduplicate public cities (API-006)` |
| 62 | `72f5bdd0` | `fix(marketplace): handle missing/changing slug & token and prevent double-submit on inquiry reply (FN-011)` |
| 63 | `d658975a` | `fix(cancellation): guard window/grace hours against Infinity and NaN (DATA-011)` |
| 64 | `74a3111c` | `fix(a11y): add role=status, 44px targets, and focus-visible rings on SecurityDepositPage (UI-013)` |
| 65 | `2c0f86a5` | `fix(pay-batch): validate token and reset stale state when token changes (FN-012)` |
| 66 | `f698ebe8` | `fix(qr-menu): prevent duplicate order submits and abort stale order tracking polls (FN-013)` |
| 67 | `8163709d` | `perf(sitemap): parallelize listings and gift-cert upstream fetches (PERF-009)` |
| 68 | `51c2e2b9` | `test(dorm): update readDormListingFields expectations for flexibleGenderEnabled (QA-003)` |
| 69 | `4d36ac14` | `fix(data): guard prepayment math against NaN/negative values and validate listing name type (DATA-012)` |
| 70 | `3ae4f7c1` | `fix(availability): guard waitlist double-submit and fix guest-split hydration dropping guests (BKG-014, BKG-015)` |
| 71 | `38df467e` | `fix(review): prevent duplicate review submits, add alert roles, and reset state on param change (FN-014)` |
| 72 | `5d50c68d` | `fix(themes): restore text selection on all 5 home themes and add hero image onError fallback (UI-014)` |
| 73 | `d5f26ca2` | `test(booking-widget): update stale source assertions for htl-129 extracted helpers (QA-004)` |
