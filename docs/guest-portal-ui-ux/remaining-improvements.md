# Atlas Guest Portal — Remaining UI/UX Improvements

Items identified during research (`ui-ux-findings.md`) that are recommended as follow-up work (intentionally deferred to avoid risky routing/structural refactors in this pass):

1. **UX-R-001 (P0):** `/profile` dead-end when opened from Navbar without `?bookingId=&t=` — add JWT-authenticated profile loading or a clean sign-in / booking-lookup fallback.
2. **UX-R-002 (P0):** Remove duplicate `/group-pickup/:code` route declaration in `src/App.tsx` (lines 407 and 484).
3. **UX-R-003 / UX-R-004 / UX-R-011 (P1–P2):** Deduplicate Navbar Trips vs Account menus, unify `Saved` vs `Wishlists` terminology, replace `☺` glyph with an icon, replace `onBlur` `setTimeout(..., 150)` with `relatedTarget` + outside-click handling, and change `"Book Now"` label to `"Find a stay"` on browsing routes.
4. **UX-R-005 (P1):** Group `BookingConfirmationPage` (2,942 lines) into progressive visual phases (*Confirmed Summary → Before Arrival → During Stay → Manage Booking*).
5. **UX-R-006 (P1):** Progressively disclose optional sections (GST, add-ons, promo/gift) inside `GuestDetailsPage` (6,623 lines).
6. **UX-R-007 (P1):** Apply minimal distraction-free checkout chrome to `/pay/:token`, `/pay-batch/:token`, and `/collect/:slug` (matching `/quick-pay/:packageCode`).
7. **UX-R-008 (P1):** Redirect signed-out `/portal` and `/guest/portal` visitors to `/login` (with secondary check-in link) instead of `/check-in`.
8. **UX-R-012 (P2):** Deduplicate legal links (`Policies`/`Terms`/`Privacy`/`Contact`) between Footer `Help` column and bottom strip.
9. **UX-R-013 (P2):** Move secondary power-user filters on `MarketplaceHomepage` / `SearchPage` into a collapsible Filters drawer.
10. **UX-R-014 / UX-R-015 (P3):** Fail fast to helpful 404 on unknown `/:shortCode` typos (plus `/account` alias) and align `YourBookingPage` vs `BookingConfirmationPage` card layouts.
