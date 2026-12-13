# Atlas Guest Portal Design System

> **Source of truth:** `src/styles/themes/base.css`, `src/styles/themes/default.css` (+ 13 registered seasonal/curated themes), `src/index.css` (`@theme`), and `src/components/ui/*`.
>
> This document supersedes stale palettes referenced in older notes (`docs/design-system.md` / `docs/ui-style-guide.md`).

---

## 1. Architecture & Theming

- **CSS variables first:** All colors, typography, spacing, radii, shadows, z-index layers, and safe-area insets are defined as CSS custom properties in `src/styles/themes/base.css` and overridden per theme via `[data-theme="<theme>"]`.
- **Tailwind v4 `@theme` bridge:** `src/index.css` maps theme custom properties into Tailwind utility classes (`bg-bg-surface`, `text-text-primary`, `border-border-input`, `shadow-level1`, etc.).
- **TypeScript mirror:** `src/styles/theme.ts` exports `themeRegistry` (14 themes) and `designTokens`.
- **Default theme (`Ivory Peach`):**
  - Warm ivory canvas (`#fefcf9`), crisp white cards (`#ffffff`), soft peach/apricot muted surfaces (`#f5c8b0` / `#fde0c8`).
  - Deep maroon ink (`#3b1f1e`) for primary text and headings.
  - Coral CTA (`#c04528`, hover `#a83c22`) with white labels (`--text-on-cta`).
  - Lavender secondary CTA (`#6f5aa8`).

### Active Theme Registry (`src/styles/theme.ts`)
| Theme key | Label | Surface polarity |
| --- | --- | --- |
| `default` | Ivory Peach | Light |
| `privateIslandNoir` | Private Island Noir | Dark |
| `jetsetPearl` | Jetset Pearl | Light |
| `ultraYachtAzure` | Ultra Yacht Azure | Dark |
| `loversRetreatBlush` | Lovers Retreat Blush | Light |
| `emeraldDynasty` | Emerald Dynasty | Dark |
| `auroraChampagne` | Aurora Champagne | Light |
| `sunriseCoral` | Sunrise Coral | Light |
| `oceanLuxury` | Ocean Luxury | Light |
| `emeraldOasis` | Emerald Oasis | Light |
| `royalViolet` | Royal Violet | Light |
| `valentine` | Romantic Rose | Light |
| `christmas` | Festive Evergreen | Light |
| `newYear` | Celebration Gold | Dark |

---

## 2. Color Tokens

### Surfaces & Text
| Token | Tailwind class | Role |
| --- | --- | --- |
| `--bg-primary` | `bg-bg-primary` / `bg-bg-page` | Page background canvas |
| `--bg-secondary` | `bg-bg-secondary` | Secondary hero / band fill |
| `--bg-surface` | `bg-bg-surface` | Cards, panels, modals, popovers |
| `--bg-muted` | `bg-bg-muted` | Soft muted fills, chips, hover surfaces |
| `--bg-subtle` | `bg-bg-subtle` | 5% ink tint over surface |
| `--bg-hover` | `bg-bg-hover` | 8% ink tint over surface |
| `--text-primary` | `text-text-primary` | Headings & primary text |
| `--text-secondary` | `text-text-secondary` | Supporting copy |
| `--text-muted` | `text-text-muted` | Captions, metadata, placeholders |
| `--text-body` | `text-text-body` | Body copy (defaults to `--text-primary`) |
| `--text-on-cta` | `text-text-on-cta` | Label drawn **on** a filled CTA button |
| `--cta-text` | `text-cta-text` | CTA-hue text drawn **on** a light/dark card surface (AA-safe) |

> **Contrast rule:** Never use `--cta-primary` directly for small text on white cards—use `--cta-text` or `--accent-text`. On filled buttons, always use `--text-on-cta` (dark ink on gold CTAs in dark themes like `noir`, white on coral CTAs in `default`).

### Borders
| Token | Tailwind class | Contrast target | Use |
| --- | --- | --- | --- |
| `--border-subtle` | `border-border-subtle` | Decorative | Cards, dividers, hairlines |
| `--border-default` | `border-border-default` | Decorative | Default panel outline (aliases `--border-subtle`) |
| `--border-strong` | `border-border-strong` | Emphasized | Hover borders, dashed empty states |
| `--border-input` | `border-border-input` | WCAG 1.4.11 `>= 3:1` | Interactive form control boundaries (`input`, `select`, `textarea`) |

### Semantic Status Colors
| Token | Default | Text-safe variant | Tailwind class |
| --- | --- | --- | --- |
| `--support-success` | `#10b981` | `--support-success-text` (`#065f46` light / `#34d399` dark footer) | `text-success` / `text-success-text` |
| `--support-warning` | `#d97706` | `--support-warning-text` (`#92400e`) | `text-warning` / `text-warning-text` |
| `--support-info` | `#2563eb` | — | `text-info` |
| `--support-error` / `--support-danger` | `#dc2626` | `--status-negative-text` (`#be123c`) | `text-error` / `text-danger` |

---

## 3. Typography

- **Display font (`--font-family-display`):** `"Cormorant Garamond", "Georgia", serif` — used for `h1`–`h4`, editorial headlines, and card titles (`Typography` component).
- **Body font (`--font-family-base`):** `"DM Sans", system-ui, -apple-system, sans-serif` — used for body copy, UI controls, forms, prices, and metadata.
- **Numeric alignment:** Use `tabular-nums` for prices, booking totals, dates, and instalment balances.

| Token | Size | Typical usage |
| --- | --- | --- |
| `--font-size-xs` | `0.75rem` (12px) | Badges, helper captions, eyebrow labels |
| `--font-size-sm` | `0.875rem` (14px) | Secondary body, form errors/helpers, metadata |
| `--font-size-md` | `1rem` (16px) | Default body, buttons, inputs |
| `--font-size-lg` | `1.125rem` (18px) | Subtitles, large buttons |
| `--font-size-xl` | `1.375rem` (22px) | `h3`, section card titles |
| `--font-size-2xl` | `1.75rem` (28px) | `h2`, modal titles |
| `--font-size-3xl` | `2.25rem` (36px) | `h1` |

Fluid display tokens in `base.css`: `--text-hero`, `--text-h2`, `--text-h3`.

---

## 4. Spacing, Radius, Shadows & Layers

### Spacing Scale
`--space-1` (`4px`), `--space-2` (`8px`), `--space-3` (`12px`), `--space-4` (`16px`), `--space-5` (`20px`), `--space-6` (`24px`), `--space-8` (`32px`).
Section rhythm utilities via `@theme`: `--container-luxury: 80rem`, `--spacing-section-gap: 4rem` / `-md: 5rem` / `-lg: 6rem`.

### Border Radius
| Token | Value | Use |
| --- | --- | --- |
| `--radius-sm` | `0.5rem` (8px) | Compact badges, inner controls |
| `--radius-md` | `0.875rem` (14px) | Form inputs, tooltips, skeletons |
| `--radius-lg` | `1.25rem` (20px) | Cards, modals, alerts, empty states |
| `--radius-xl` | `1.25rem` (20px) | Large containers |
| `--radius-2xl` | `1.5rem` (24px) | Hero panels |
| `--radius-pill` | `50px` | Buttons, chips, status pills |

### Elevation Shadows
- `--shadow-level-1` (`shadow-level1`): subtle resting elevation for cards and chips.
- `--shadow-level-2` (`shadow-level2`): raised panels, popovers, and primary cards.
- `--shadow-level-3` (`shadow-level3`): interactive card hover and modal depth.
- `--shadow-cta` (`shadow-cta`): theme-tinted glow for primary CTAs (`color-mix(in srgb, var(--cta-primary) 40%, transparent)`).

### Z-Index Ladder
`--z-base (0)` < `--z-dropdown (10)` < `--z-sticky (20)` < `--z-floating (30)` < `--z-overlay (40)` < `--z-modal (50)` < `--z-toast (60)`.

### Safe Areas
Always reference `--safe-area-top|right|bottom|left` on fixed/sticky headers, footers, and mobile booking bars instead of raw `env()` literals.

---

## 5. Core UI Primitives (`src/components/ui/`)

### Buttons (`Button.tsx`, `.rb-button`)
- **Variants:** `primary` (filled `--cta-primary` with `--text-on-cta`), `secondary` (surface with `--border-strong`), `ghost` (transparent).
- **Sizes:** `sm`, `md` (default), `lg`.
- **Touch target:** Minimum `48px × 48px` (`min-height: 48px; min-width: 48px`).
- **Loading state:** `loading={true}` disables the button, sets `aria-busy="true"`, announces `"Loading…"` to screen readers, and displays a centered spinner colored with `--text-on-cta` (primary) or `--text-primary` (secondary/ghost).
- **Focus:** `2px solid var(--accent-primary)` with `2px` offset on `:focus-visible`.

### Inputs (`Input.tsx`, `.rb-input`)
- **Polymorphic:** `as="input"` (default), `"textarea"`, or `"select"`.
- **States:** `default`, `error`, `success`, `warning`. Passing `error="..."` automatically applies `.rb-input--error`, `aria-invalid="true"`, and `role="alert"` on the error text.
- **Unique IDs:** Uses React `useId()` to bind `aria-describedby` without DOM ID collisions when multiple fields show errors or helpers simultaneously.
- **Border:** Uses `--border-input` (`>= 3:1` WCAG 1.4.11 contrast against the surface).
- **Minimum height:** `48px` for comfortable mobile typing and tap hygiene.

### Cards (`Card.tsx`, `.rb-card`)
- **Variants:** `default` (`--bg-surface`, `--border-subtle`, `--shadow-level-2`), `muted` (subtle muted-to-surface vertical gradient), `interactive` (hover lift + `--shadow-level-3` + keyboard `:focus-visible` ring).

### Modals (`Modal.tsx`, `.rb-modal`)
- **Accessibility:** Uses `useFocusTrap` for keyboard focus trapping and return on close (WCAG 2.4.3 / 2.1.2), Escape-to-close, `role="dialog"`, `aria-modal="true"`, and unique `useId()`-backed `aria-labelledby`.
- **Scroll lock:** Captures and restores the previous `document.body.style.overflow` value on close.
- **Close button:** `48px × 48px` tap target with an inline `aria-hidden` SVG icon and `aria-label="Close modal"`.

### Dropdowns & Popovers (`FeeInfoTip.tsx`, `GuestTypeSelector.tsx`)
- Must support click/tap **and** keyboard Escape + outside-click dismissal.
- Anchor within `--z-dropdown` / `--z-overlay` and respect mobile viewport widths without horizontal clipping.

### Typography (`Typography.tsx`, `.rb-typography`)
- **Variants:** `h1`, `h2`, `h3`, `subtitle`, `body`, `muted` with semantic tag defaults overridable via `as`.

### Icons
- Use `lucide-react` consistently for UI icons (`aria-hidden="true"` when decorative, paired with text or `aria-label` on icon-only buttons).
- Reserve inline SVG for lightweight primitive chrome (e.g., modal close icon).

---

## 6. Status Indicators, Badges, Skeletons & Empty States

- **Badges (`.rb-badge`):** Pill-shaped (`--radius-pill`) in `sm`/`md`/`lg` with semantic tones: `primary`, `secondary`, `success`, `warning`, `error`, `info`. Warning/info use text-safe contrast tokens.
- **Alerts (`.rb-alert`):** Tinted semantic surface with matching border, icon, title, message, and optional actions/close button. Use `role="alert"` for errors and `role="status"` for non-urgent updates.
- **Status Dots (`.rb-status-dot`):** `8px × 8px` circular indicators in `--success`, `--warning`, `--error`, `--info` variants for booking timelines, payment instalments, and live sync status.
- **Skeletons (`.rb-skeleton`):** Token-driven gradient shimmer (`.rb-skeleton-shimmer`) that automatically pauses when `prefers-reduced-motion: reduce` is active.
- **Empty States (`.rb-empty-state`):** Centered dashed card (`--border-strong`, `--bg-surface`) with display heading, concise supporting copy (`max-width: 36ch`), and clear recovery action (e.g., Clear filters / Browse stays).

---

## 7. Motion & Reduced Motion

- Standard durations: `--transition-fast (160ms)`, `--transition-base (240ms)`, `--transition-slow (360ms)`.
- Easings: `--transition-ease` (`cubic-bezier(0.25, 0.46, 0.45, 0.94)`), `--ease-spring` (`cubic-bezier(0.34, 1.56, 0.64, 1)`).
- `src/index.css` includes a global `@media (prefers-reduced-motion: reduce)` rule that disables smooth scroll, shortens transitions/animations, and halts shimmer loops.
