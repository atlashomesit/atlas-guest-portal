# Atlas Guest Portal — UI/UX Implementation Plan

## Objective
Modernize the Atlas Guest Portal into a cohesive, mobile-first, accessible hospitality booking experience on `dev` without breaking API contracts, payment processing, or existing business logic.

## Execution Phases

| Phase | Owner(s) | Scope | Status |
|---|---|---|---|
| **1. Research & Audit** | `ux-research` | Audit all routes, navigation, journeys, and docs → `design-audit.md`, `ui-ux-findings.md` | Done |
| **2. Design System Foundation** | `ux-design-system` | Fix circular `@theme` radii, add semantic status/shadow tokens, fix `Button`/`Input`/`Modal` primitives, write `design-system.md` | Done (`2c2060db`) |
| **3. Homepage & Discovery** | `ux-discovery` | Shimmer `SkeletonCard`, elevated `MarketplaceListingCard`, framed desktop filters, flexible-date empty state, 44px pills | Done (`b1ce7f10`) |
| **4. Property Details** | `ux-property` | Sparse-photo gallery grid, mobile location wrap, 44px controls, Share/Save icons, tokenized photo tour/gallery | Done (`3f3c1714`) |
| **5. Booking Experience** | `ux-booking` | Semantic search errors, 2-step checkout progress bar, `htmlFor` labels, explicit `Total` & amber `Awaiting approval` badge | Done (`63764f1c`) |
| **6. Payment UI** | `ux-payment` | Tokenized payment screens, skeleton loaders, trust badges, spinners + reassurance, receipt/alert cards (zero logic changes) | Done (`f2f39c9e`) |
| **7. Guest Account & Management** | `ux-account` | Tokenized `GuestLoginPage`/`MyDataPage`/`ProfilePage`, `MyBookingsPage` count badges, `FavoritesPage`/`RecentlyViewedPage` empty states, `YourBookingPage` status pill | Done (`0c1fe1ef`) |
| **8. Mobile-First Ergonomics** | `ux-mobile` | `overflow-x: clip`, 44px touch targets, safe-area insets on sticky bars/drawer/footer, drawer scroll containment | Done (`865c743d`) |
| **9. Accessibility (WCAG 2.1 AA)** | `ux-a11y` | Live regions (`role="alert"`/`role="status"`), `htmlFor`/`id` & `aria-describedby` wiring, `aria-expanded`, `wcagA11yFixes.test.tsx` | Done |
| **10. QA & Verification** | `ux-qa` + Coordinator | Diff review, targeted Vitest suites, `npm run typecheck`, `npm run build`, push to `origin/dev` | Done |
