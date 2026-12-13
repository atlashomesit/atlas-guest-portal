# Atlas Guest Portal — Prioritized UI/UX Findings

**Format:** `UX-R-NNN | Priority | Page / Component | Problem + Why | Recommended Improvement + Expected UX`  
**Audit Baseline:** `dev` (`5147301b`)  
**Companion Doc:** [design-audit.md](design-audit.md)

---

## P0 — Critical Usability & Navigation Dead-Ends

### `UX-R-001` | P0 | `ProfilePage` (`/profile`) & `Navbar` (`tripsMenuNav`)
- **Evidence:** `src/config/navigation.ts:37`, `src/components/commonComponents/navbar/Navbar.tsx:415,472,587`, `src/pages/ProfilePage.tsx:46-48,135-140`
- **Problem + Why:** Clicking **My profile** in the desktop Trips menu, desktop Account menu, or mobile drawer navigates to `/profile` with no query string. `ProfilePage` requires `?bookingId=...&t=...` and immediately renders an error (*"Profile link is missing booking details. Please use the link from your booking confirmation."*). Guests who want to view or edit their profile hit an instant dead-end.
- **Recommended Improvement + Expected UX:** Support JWT-authenticated guest profile loading on `/profile` (or show a clear sign-in / booking-lookup prompt when neither JWT nor magic-link params exist). Clicking **My profile** should always lead to a usable profile or sign-in screen.

### `UX-R-002` | P0 | `src/App.tsx` (`/group-pickup/:code`)
- **Evidence:** `src/App.tsx:407` and `src/App.tsx:484`
- **Problem + Why:** The route `/group-pickup/:code` is declared twice. Duplicate route definitions create maintenance traps where updates to one route (e.g., chrome hiding, guards, props) are silently shadowed by the first match.
- **Recommended Improvement + Expected UX:** Keep a single `/group-pickup/:code` declaration (line `407`) and remove the duplicate on line `484` for clean, predictable routing.

---

## P1 — High-Impact UX, Hierarchy & Terminology Issues

### `UX-R-003` | P1 | `Navbar` & `navigation.ts` (Redundant menus & conflicting labels)
- **Evidence:** `src/components/commonComponents/navbar/Navbar.tsx:215,399-428,454-501`, `src/config/navigation.ts:17-22,33-38`, `src/components/commonComponents/footer/Footer.tsx:206-210`
- **Problem + Why:**
  - The **Trips** dropdown and **Account** avatar menu duplicate the exact same `tripsMenuNav` items.
  - `primaryNav` maps the label `Trips` to `/search` (a search page, not bookings). `Navbar` hides it (`item.label !== 'Trips'`), but `Footer` still renders `Trips → /search`.
  - Favorites are called `Saved` in the navbar (`Navbar.tsx:440`) and `Wishlists` in the account dropdown (`Navbar.tsx:489`).
  - The account button uses a bare Unicode `☺` glyph (`Navbar.tsx:464`).
- **Recommended Improvement + Expected UX:** Rename `primaryNav`'s `/search` item to `Search` or `Explore`, give **Trips** and **Account** distinct responsibilities (or merge into one clear menu), standardize on `Saved` (with subtitle "Wishlists & saved stays" if helpful), and swap `☺` for a standard crisp user icon. Guests understand each destination immediately with zero guesswork.

### `UX-R-004` | P1 | `Navbar` (Dropdown `onBlur` race condition)
- **Evidence:** `src/components/commonComponents/navbar/Navbar.tsx:254,406,462`
- **Problem + Why:** `langMenuOpen`, `tripsMenuOpen`, and `accountMenuOpen` close after `onBlur={() => setTimeout(..., 150)}`. On slower touch devices, assistive tech, or keyboard tabbing into menu items, the menu can close mid-interaction before the click registers.
- **Recommended Improvement + Expected UX:** Replace the timed `onBlur` close with a container `onBlur` check (`!event.currentTarget.contains(event.relatedTarget)`) plus outside-click listener and existing `Escape` handler. Menus remain reliable for mouse, touch, and keyboard users.

### `UX-R-005` | P1 | `BookingConfirmationPage` (Card overload & missing journey grouping)
- **Evidence:** `src/pages/BookingConfirmationPage.tsx:9-67` (2,942 lines total; 25+ imported feature cards)
- **Problem + Why:** Right after paying, guests face a long stack of confirmation details, QR codes, Wi-Fi, deposit holds, guidebook, weather, safety, dietary, refund tracker, extension, reschedule, modify, GST, co-travellers, luggage, lost items, staff tips, add-ons, and more. Everything competes visually with the three things a just-booked guest cares about: **Is it confirmed? When/where is check-in? What should I do next?**
- **Recommended Improvement + Expected UX:** Organize the page into progressive sections/tabs: (1) **Confirmed Summary** (dates, ref, total, calendar/directions), (2) **Before Arrival** (checklist, ID/pre-arrival, house rules, deposit), (3) **During Your Stay** (Wi-Fi, door code, guidebook, requests, host messages), and (4) **Manage Booking** (modify, extend, GST invoice, cancel, share). Lower cognitive load while keeping every feature discoverable.

### `UX-R-006` | P1 | `GuestDetailsPage` (Checkout cognitive load & inline `.gd-*` styling)
- **Evidence:** `src/pages/booking/GuestDetailsPage.tsx:1-17` (6,623 lines total)
- **Problem + Why:** The checkout page bundles stay summary, guest PII, optional add-ons, promo codes, gift certificates, company GST, booking-for-someone-else fields, dorm acknowledgements, payment plans, Razorpay, UPI, and recovery logic in a single massive component with custom `.gd-*` styles. Optional fields clutter the primary path to Pay, and guests lack a clear visual step indicator (`1. Stay → 2. Details → 3. Pay`).
- **Recommended Improvement + Expected UX:** Add a concise 3-step progress indicator, keep required guest details + primary summary + Pay CTA front and center, and collapse optional blocks (add-ons, GST invoice, promo/gift card, special requests) into clean expandable cards.

### `UX-R-007` | P1 | Payment Routes (`PayLinkPage`, `PayBatchPage`, `CollectPage`)
- **Evidence:** `src/App.tsx:274-280,428,431-433`
- **Problem + Why:** `/quick-pay/:packageCode` hides the full marketing `Navbar` and `Footer` to keep focus on checkout, whereas `/pay/:token`, `/pay-batch/:token`, and `/collect/:slug` render the full site navigation, promotional links, and footer. Guests paying a balance or deposit from WhatsApp can easily click away mid-payment or feel confused by unrelated marketing chrome.
- **Recommended Improvement + Expected UX:** Use a minimal distraction-free checkout header (brand logo + "Secure payment" lock indicator + support link) across all payment routes, matching `/quick-pay/:packageCode`.

### `UX-R-008` | P1 | `GuestPortalAliasRedirect` (`/portal`, `/guest/portal`)
- **Evidence:** `src/App.tsx:185-192,425-427`
- **Problem + Why:** Unauthenticated guests visiting `/portal` or `/guest/portal` are silently redirected to `/check-in` rather than `/login` or a booking-lookup hub. Guests trying to view past bookings or manage an account unexpectedly land on self check-in.
- **Recommended Improvement + Expected UX:** Redirect unauthenticated `/portal` / `/guest/portal` visitors to `/login` (with a clear secondary link to self check-in / booking reference lookup).

---

## P2 — Design Consistency, Visual Polish & Mobile Ergonomics

### `UX-R-009` | P2 | Design Docs (`docs/design-system.md`, `docs/ui-style-guide.md`)
- **Evidence:** `docs/design-system.md:7-25` vs `docs/ui-style-guide.md:9-21`, `src/App.tsx:141`, `src/pages/YourBookingPage.tsx:33`
- **Problem + Why:** Both design docs define conflicting palettes (linen/pastel-blue/muted-blue vs `#ede7c7`/`#2f4b86`) and conflicting token names (`--border-strong` vs `--border-default`, `--shadow-level-1|2` vs `--shadow-soft`/`--shadow-strong`), while runtime fallbacks use terracotta (`#b8472f`). Engineers and designers cannot tell which tokens are canonical.
- **Recommended Improvement + Expected UX:** Publish a single authoritative design system in `docs/guest-portal-ui-ux/design-system.md`, align shadow/border token names (`shadow-level1` vs `shadow-level-1`), and archive or link the old docs.

### `UX-R-010` | P2 | `GuestLoginPage` (Inline hardcoded styles & missing navigation exits)
- **Evidence:** `src/pages/GuestLoginPage.tsx:133-199`
- **Problem + Why:** The login page relies on inline CSS with hardcoded white backgrounds, grays (`#6b7280`, `#d1d5db`), error reds (`#fee2e2`, `#dc2626`), and `#b8472f` fallback instead of design tokens. It also offers no quick link back to browse stays or look up a booking by confirmation link.
- **Recommended Improvement + Expected UX:** Migrate `GuestLoginPage` to shared UI primitives/tokens (`bg-bg-surface`, `text-text-primary`, `border-border-subtle`, `bg-cta-primary`) and add secondary links for "Back to stays" and "Have a booking link?".

### `UX-R-011` | P2 | `Navbar` (`Book Now` CTA wording on non-property routes)
- **Evidence:** `src/components/commonComponents/navbar/Navbar.tsx:123-193,503-512`, `src/config/navigation.ts:56`
- **Problem + Why:** On every page except property details, clicking **Book Now** navigates to `/search`. Using a commitment label ("Book Now") when the guest is actually sent to search can feel abrupt or misleading.
- **Recommended Improvement + Expected UX:** Keep **Book Now** on property-details pages (where it scrolls to the booking form), and use **Find a stay** / **Search stays** on browsing pages — or emphasize the search pill as the primary discovery action.

### `UX-R-012` | P2 | `Footer` (Duplicate legal links & small mobile link targets)
- **Evidence:** `src/components/commonComponents/footer/Footer.tsx:203-284`
- **Problem + Why:** `Policies`, `Terms`, `Privacy`, and `Contact` appear in both the `Help` column and the bottom copyright strip. Vertical link lists (`gap-2 text-base`) lack explicit `min-h-11` tap areas on mobile, unlike the social icon row (`line 193`).
- **Recommended Improvement + Expected UX:** Keep legal links consolidated cleanly in the bottom strip (or remove redundant links from `Help` so `Help` focuses on FAQs, Check-in, Contact/WhatsApp) and give footer links comfortable mobile tap padding.

### `UX-R-013` | P2 | `MarketplaceHomepage` & `SearchPage` (Discovery clutter)
- **Evidence:** `src/pages/MarketplaceHomepage.tsx` (2,789 lines), `src/pages/SearchPage.tsx` (2,568 lines)
- **Problem + Why:** Discovery pages expose many power-user controls simultaneously (categories, themes, amenity pills, price histogram, accessibility checkboxes, split stays, compare drawer, map view, price-drop alerts, long-stay calculator, group quote forms). This weakens first-impression clarity for guests who just want to pick dates, see great stays, and compare total prices.
- **Recommended Improvement + Expected UX:** Keep primary discovery clean (search bar, top categories, sort, and crisp listing cards with price/capacity/rating/CTA) and group secondary filters inside an expandable **Filters** drawer/modal.

---

## P3 — Architectural Hygiene & Maintainability Affecting UX Velocity

### `UX-R-014` | P3 | `src/App.tsx` (`/:shortCode` catch-all masking invalid routes)
- **Evidence:** `src/App.tsx:487-488`
- **Problem + Why:** Single-segment typos (e.g., `/profle`, `/setting`, `/account`) match `/:shortCode` and pass through `ShortLinkRedirect` before ever reaching `PageNotFound`, adding latency/flicker on mistyped URLs.
- **Recommended Improvement + Expected UX:** Ensure `ShortLinkRedirect` fails fast to a helpful 404 with navigation links ("Search stays", "My bookings", "Go home"), and add common aliases where appropriate (e.g., `/account` → `/my-bookings`).

### `UX-R-015` | P3 | `YourBookingPage` vs `BookingConfirmationPage` (Dual booking-view mental model)
- **Evidence:** `src/pages/YourBookingPage.tsx:19-22` (380 lines), `src/pages/BookingConfirmationPage.tsx` (2,942 lines)
- **Problem + Why:** Guests may receive either `/your-booking/:token` (read-only WhatsApp view) or `/booking/:bookingId` (full interactive confirmation hub) with different visual layouts, wording, and capabilities.
- **Recommended Improvement + Expected UX:** Align visual card headers, typography, and terminology (`Total`, `Booking ref`, `Check-in`, `Check-out`, `Receipt`) across both views so guests perceive one cohesive Atlas stay experience.
