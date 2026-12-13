# Atlas Guest Portal — Design & UX Audit

**Branch / Commit:** `dev` (`5147301b`)  
**Scope:** Routes (`src/App.tsx`), navigation shell (`Navbar`, `Footer`, `src/config/navigation.ts`), existing design docs (`docs/design-system.md`, `docs/ui-style-guide.md`), and the core guest journey (`Homepage → Search → Property Details → Booking → Payment → Confirmation → Account / Manage Booking`).  
**Date:** 2026-12-13

---

## 1. Executive Summary

The Atlas Guest Portal is functionally rich and supports both the **Atlastays marketplace** and **single-tenant white-label storefronts**, plus standalone operational flows (kiosk, QR menu, pay links, link-in-bio, embeds). However, rapid feature layering has created three systemic UX problems:

1. **Fragmented information architecture & duplicate navigation paths** — Guests encounter competing labels (`Stays`, `Trips`, `Saved`, `Wishlists`, `Account`, `Book Now`, `My bookings`, `Your booking`) across the top nav, Trips dropdown, Account dropdown, and mobile menu, with identical link lists rendered in multiple places.
2. **Design-token drift & mixed visual languages** — Two existing docs (`docs/design-system.md` and `docs/ui-style-guide.md`) describe incompatible token palettes, while key pages (`GuestLoginPage.tsx`, `App.tsx`, `GuestDetailsPage.tsx`) mix hardcoded hex colors, inline styles, and custom CSS namespaces (`.gd-*`) alongside Tailwind token classes.
3. **Cognitive overload in monolithic journey pages** — Core conversion and post-booking pages range from **2,568 to 6,623 lines** (`GuestDetailsPage.tsx` 6,623, `PropertyDetails.tsx` 3,433, `SelfCheckIn.tsx` 3,195, `BookingConfirmationPage.tsx` 2,942, `MarketplaceHomepage.tsx` 2,789, `SearchPage.tsx` 2,568), accumulating dozens of optional cards, banners, and secondary actions that compete with the single primary action at each step.

---

## 2. Route Architecture Audit (`src/App.tsx`)

Total route table spans `src/App.tsx:338-489` (~70+ routes including redirects and aliases).

### 2.1 Core Guest Journey Routes
| Stage | Route(s) | Page / Entry | Notes |
| --- | --- | --- | --- |
| Discovery / Home | `/` | `MarketplaceHomepage` or themed `Home` (`App.tsx:338-341`) | Branches on `isMarketplaceMode() && isAtlastaysMarketplaceSurface()` |
| Search & Browse | `/search`, `/destinations`, `/explore`, `/chain-search`, `/hotels`, `/homestays-in-:citySlug` | `SearchPage`, `DestinationsPage`, `ChainSearchPage`, `AtlasOnlyCityLanding` (`App.tsx:351-380,409-410`) | Multiple overlapping discovery entry points |
| Property Details | `/homes/:propertySlug/:unitSlug` + 5 legacy redirects | Themed `PropertyDetails` (`App.tsx:393-398`) | Legacy `/property_details/:id`, `/properties/:id`, `/property/:id`, `/listings/:id`, `/homes/:roomNo` |
| Booking / Checkout | `/book/:propertySlug/:unitSlug/details`, `/reserve` | `GuestDetailsPage`, `Reserve` (`App.tsx:399,476`) | Step 2 holds stay draft until user taps **Pay** (`GuestDetailsPage.tsx:5-10`) |
| Payment Links | `/pay/:token`, `/pay-batch/:token`, `/quick-pay/:packageCode`, `/collect/:slug`, `/booking/:bookingId/deposit` | `PayLinkPage`, `PayBatchPage`, `QuickPayPage`, `CollectPage`, `SecurityDepositPage` (`App.tsx:412,428,431-433`) | Five distinct payment surfaces with inconsistent chrome (`quick-pay` hides nav/footer; others keep full nav/footer) |
| Confirmation & Post-Booking | `/booking/:bookingId`, `/my-booking/:bookingId`, `/your-booking/:token` | `BookingConfirmationPage`, `YourBookingPage` (`App.tsx:400-401,435`) | Two separate "view my booking" pages with overlapping responsibilities |
| Check-in & Stay | `/check-in`, `/check-in/:bookingRef`, `/checkin*`, `/pre-arrival`, `/house-rules/:bookingRef`, `/kiosk*`, `/lobby/:token` | `SelfCheckIn`, `PreArrivalFormPage`, `HouseRulesAcceptPage`, `KioskCheckIn`, `LobbyCheckinLinkPage` (`App.tsx:413-422,429,434`) | Multiple arrival entry points |
| Account & Saved | `/login`, `/my-bookings`, `/bookings`, `/profile`, `/favorites`, `/wishlists/:shareToken`, `/saved`, `/recent`, `/guest/portal`, `/portal` | `GuestLoginPage`, `MyBookingsPage`, `ProfilePage`, `FavoritesPage`, `RecentlyViewedPage` (`App.tsx:426-427,451-454,462-465,470`) | `/guest/portal` redirects to `/check-in` when logged out instead of `/login` (`App.tsx:186-192`) |

### 2.2 Structural Route Issues Found
- **Duplicate route definition:** `/group-pickup/:code` is declared **twice** in `src/App.tsx` — at line `407` and again at line `484`.
- **Catch-all risk:** `/:shortCode` (`App.tsx:487`) sits immediately above `/*`, so any unaliased typo or mistyped route hits `ShortLinkRedirect` instead of a clean 404.
- **Unauthenticated portal redirect mismatch:** `GuestPortalAliasRedirect` (`App.tsx:186-192`) sends signed-out guests visiting `/portal` or `/guest/portal` to `/check-in` rather than `/login` or a booking-lookup hub.
- **Footer/Navbar chrome inconsistency across payment routes:** `shouldHideNavbar` / `shouldHideFooter` (`App.tsx:277-280`) hides chrome on `/quick-pay/:packageCode`, leaving `/pay/:token`, `/pay-batch/:token`, and `/collect/:slug` with full marketing navigation and footer links that can distract guests mid-payment.

---

## 3. Navigation & Information Architecture (`Navbar.tsx`, `Footer.tsx`, `navigation.ts`)

### 3.1 Desktop Navbar (`src/components/commonComponents/navbar/Navbar.tsx`)
- **Two stacked bars** (utility bar at lines `224-293` + main header at lines `295-521`) plus search pill, nav links, Trips dropdown, Saved link, Account avatar button, and Book Now CTA.
- **Redundant menu contents:** The **Trips** dropdown (`Navbar.tsx:399-428`) renders `tripsMenuNav` (`Search stays`, `My bookings`, `Recently viewed`, `My profile`). The **Account** avatar menu (`Navbar.tsx:454-501`) renders the **exact same `tripsMenuNav` list again** plus `Wishlists` and `Help`.
- **Confusing terminology:**
  - `primaryNav` (`src/config/navigation.ts:17-22`) defines `Trips → /search`, even though `Navbar.tsx:215` hides it and replaces it with a `Trips ▾` dropdown containing `My bookings`, `My profile`, etc. Meanwhile `Footer.tsx:206-210` still renders `Trips` pointing directly to `/search`!
  - Top bar says `Saved` (`Navbar.tsx:440`), Account menu says `Wishlists` (`Navbar.tsx:489`), both linking to `/favorites`.
  - Account trigger uses a raw Unicode smiley glyph `☺` (`Navbar.tsx:464`) instead of a crisp icon with an accessible visual cue.
  - `Book Now` button (`Navbar.tsx:503-512`) navigates to `/search` on non-property pages — "Search stays" or "Find a stay" sets clearer expectations than a commitment verb ("Book Now") when no dates or listing are chosen.
- **Dropdown interaction fragility:** `onBlur` closes `langMenuOpen`, `tripsMenuOpen`, and `accountMenuOpen` via a blind `setTimeout(..., 150)` (`Navbar.tsx:254,406,462`), which can race with slow taps, screen readers, or keyboard focus inside the menu.

### 3.2 Footer (`src/components/commonComponents/footer/Footer.tsx`)
- **Strong compliance foundation:** Includes conditional GST Verified badge (`173-178`), dynamic white-label legal/MOR disclosure (`310-362`), and proper `min-h-11 min-w-11` social touch targets (`193`).
- **IA & redundancy issues:**
  - `Policies`, `Terms`, `Privacy`, and `Contact` are listed in **both** the `Help` column (`Footer.tsx:241-250` via `helpNav`) **and** the bottom legal strip (`Footer.tsx:268-284`).
  - `Quick Links` renders `primaryNav` (`Footer.tsx:206-210`), which exposes the mislabeled `Trips → /search` link.
  - `Footer` has `pb-28 md:pb-24` (`155`) to clear floating widgets/cookie bars, creating generous but occasionally abrupt bottom whitespace on desktop pages without a sticky bar.
  - Contact/legal links inside `Footer.tsx:207,233,245` lack `min-h-11` / vertical tap spacing for mobile thumb comfort.

---

## 4. Design System & Token Consistency

Comparing the two existing docs reveals direct contradictions:

| Concept | `docs/design-system.md` | `docs/ui-style-guide.md` | Code Reality |
| --- | --- | --- | --- |
| Palette intent | Linen canvas, pastel-blue accent, muted-blue CTA (`lines 7-11, 25`) | `#ede7c7` bg, `#2f4b86` brand (`lines 9-16`) | `App.tsx:141` & `GuestLoginPage.tsx:181` fall back to `#b8472f` (terracotta) |
| Border token | `--border-strong` (`line 12`) | `--border-default` (`line 19`) | Mixed across pages (`border-border-subtle`, `#d1d5db`, `#dcd3b3`) |
| Shadow tokens | `--shadow-level-1|2` (`line 17`) | `--shadow-soft` / `--shadow-strong` (`line 20`) | `YourBookingPage.tsx:33` uses `shadow-level1` (no hyphen); `GuestLoginPage.tsx:136` uses inline `rgba(0,0,0,0.1)` |
| Surface / text tokens | `--bg-primary`, `--bg-surface`, `--text-primary`, `--text-muted` | Adds `--text-body`, `--text-contrast`, `--color-bg`, `--color-surface` | `GuestLoginPage.tsx:136-190` bypasses tokens entirely with inline styles |

**Recommendation:** Consolidate on a single canonical design-system document (`docs/guest-portal-ui-ux/design-system.md`) owned by `@ux-design-system`, deprecate conflicting palette descriptions, and replace hardcoded inline hex values on guest-facing pages (`GuestLoginPage.tsx`, `LazyFallback` in `App.tsx`).

---

## 5. End-to-End Core User Journey Audit

```
Homepage → Search → Property Details → Booking (Guest Details) → Payment → Confirmation → Account / Manage Booking
```

1. **Homepage (`MarketplaceHomepage.tsx`, 2,789 lines)**
   - Dense filter/feature surface (categories, themes, amenity pills, price histogram, accessibility checkboxes, split-stay pairs, compare drawer, map view, save-search modal) lives in one file. First-time guests benefit from a calmer hero → search → top-rated stays progression, with advanced filters collapsed under "Filters".
2. **Search (`SearchPage.tsx`, 2,568 lines)**
   - Rich filtering, flexible date chips, image search, compare drawer, and waitlist support, but multiple secondary widgets (price-drop alert, long-stay calculator, group/quote forms, recently viewed strip) compete with scanability of result cards and primary "View details" actions.
3. **Property Details (`src/themes/heritage/PropertyDetails.tsx`, 3,433 lines)**
   - Long vertical scroll with extensive trust/policy/rating/sleeping/dorm/cluster sections. Note also that the `classic` / `heritage` / `coastal` / `editorial` / `noir` / `photoFirst` themes make visual consistency harder to maintain unless core layout blocks share primitives.
4. **Booking / Checkout (`src/pages/booking/GuestDetailsPage.tsx`, 6,623 lines)**
   - Huge single-file checkout combining add-ons, promo codes, gift certificates, company GST, staying-guest fields, dorm gender/age acknowledgements, payment plans, Razorpay, UPI, abandoned-checkout recovery, and inline `.gd-*` CSS copied from a design bundle (`lines 12-16`). Clearly needs visual step hierarchy (`1. Your stay → 2. Guest details → 3. Payment`) and grouped collapsible optional sections (GST, add-ons, booking for someone else).
5. **Payment (`PayLinkPage.tsx`, 612 lines + sibling payment routes)**
   - Good separation of payment logic from amount calculation (`PayLinkPage.tsx:30`), plus explicit handling for unconfirmed Razorpay payments (`91-92`). However, keeping the full marketing `Navbar`/`Footer` on `/pay/:token`, `/pay-batch/:token`, and `/collect/:slug` weakens checkout focus compared to `/quick-pay/:packageCode`.
6. **Confirmation (`BookingConfirmationPage.tsx`, 2,942 lines)**
   - Over 25 distinct post-booking cards imported at the top of the file (`lines 9-67`: weather, QR, Wi-Fi, deposit hold, arrival pass, messages, guidebook, emergency safety, A2HS, dietary, refund tracker, extension, modify, language, GST, co-travellers, self-checkout, gift cert redeem, photo guide, reschedule, bunk pin gate, express checkout, companion hub, service requests, tip, pre-arrival extras, checklist bar, luggage, extra guest, lost item, trip share, payment plan). Without clear progressive disclosure (Now / Before arrival / During stay / Manage), guests face an overwhelming wall of cards right after paying.
7. **Account & Manage Booking (`GuestLoginPage.tsx`, `MyBookingsPage.tsx`, `ProfilePage.tsx`, `YourBookingPage.tsx`, `FavoritesPage.tsx`)**
   - **Critical UX gap in `ProfilePage.tsx`:** A signed-in guest clicking **"My profile"** from the Navbar/Account menu (`navigation.ts:37`, `Navbar.tsx:415,472`) lands on `/profile` **without `?bookingId=&t=` query params**, which immediately shows an error: *"Profile link is missing booking details. Please use the link from your booking confirmation."* (`ProfilePage.tsx:136-140`).
   - **Login page polish gap:** `GuestLoginPage.tsx:133-199` uses raw inline styles, white card, hardcoded grays/terracotta, and a `500ms` redirect timeout (`116-118`) with no link back to home or booking lookup.
   - **Two competing booking-view pages:** `MyBookingsPage.tsx` uses JWT or `?guestId=&t=`, `BookingConfirmationPage.tsx` uses `/booking/:bookingId`, and `YourBookingPage.tsx` uses `/your-booking/:token` (read-only). Guests need clearer signposting for which actions are available in each view.

---

## 6. Recommended Modernization Priorities

1. **P0 — Fix broken navigation dead-end:** Route `/profile` cleanly for JWT-authenticated guests (or redirect/explain sign-in cleanly instead of demanding `?bookingId=&t=`), and remove the duplicate `/group-pickup/:code` route.
2. **P1 — Unify navigation & terminology:** Rename `Trips → /search` in `navigation.ts`, deduplicate Trips vs Account menus, unify `Saved` / `Wishlists`, replace `☺` with a proper account icon, and fix `Navbar` `onBlur` dropdown race conditions.
3. **P1 — Progressive disclosure on Confirmation & Checkout:** Group `BookingConfirmationPage` cards into clear lifecycle phases (Confirmed Summary → Before Arrival → During Stay → Manage Booking) and group optional fields in `GuestDetailsPage` behind clean accordions.
4. **P1 — Minimal chrome on all payment routes:** Apply distraction-free header/footer treatment to `/pay/:token`, `/pay-batch/:token`, and `/collect/:slug` matching `/quick-pay/:packageCode`.
5. **P2 — Token unification & component polish:** Reconcile `docs/design-system.md` / `docs/ui-style-guide.md`, migrate `GuestLoginPage.tsx` off inline hex styles, and tighten mobile tap targets in `Footer.tsx`.
6. **P2/P3 — Route hygiene & modularization:** Revisit `/portal` redirect target, deduplicate `Footer` legal links, and incrementally break up the 2.5k–6.6k line journey pages into focused view sections.
