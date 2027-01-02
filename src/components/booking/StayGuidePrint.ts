/**
 * TASK-102057 — printable Stay Receipt & Stay Guide for tenant whitelabel portals.
 *
 * Both documents are built from booking data ALREADY on the booking confirmation
 * page (no new API calls) and opened via a same-origin Blob URL (with a hidden
 * print iframe fallback when pop-ups are blocked) so iOS Safari and desktop
 * browsers render the full document instead of a blank `about:blank` tab. The
 * document carries inline `<style>` for `@media print` so the user gets a clean
 * A4 layout, plus on-screen styles that mirror the in-app document card.
 *
 * Reusing the existing /voucher PDF endpoint for the receipt would be the
 * trivially-correct path — the voucher IS the booking folio — but the task
 * requires an in-portal, branded, page-derived receipt: this module renders
 * one from the same BookingSummary the page already shows, so the wording
 * matches what the guest sees on screen (no second source of truth).
 */

import { formatCurrency } from "../../utils/formatting";
import { resolveGoogleMapsLink } from "../../utils/mapsUrl";

export interface StayGuidePrintArgs {
  bookingId: number;
  guestName?: string;
  propertyName: string;
  listingName?: string;
  checkinDate: string;
  checkoutDate: string;
  nights: number;
  propertyAddress: string;
  googleMapsUrl?: string | null;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  propertyPhone: string;
  checkInTime?: string;
  checkOutTime?: string;
  wifiVisible?: boolean;
  wifiName?: string;
  wifiPassword?: string;
  checkinInstructions?: string;
  brandName: string;
  /** Tenant-level fallback phone (never leaks the Atlas default for whitelabel tenants). */
  fallbackPhone?: string;
  /** Tenant-level fallback email. */
  fallbackEmail?: string;
  /** Currency code (e.g. INR). Defaults to INR. */
  currency?: string;
  /** Total booking amount incl. GST — shown on the receipt only. */
  totalAmount?: number;
  /** Optional GST invoice number — shown on the receipt when present. */
  gstInvoiceNumber?: string | null;
  /** TASK-10300080: True only when the booking's host is GST-registered and can issue GST invoices. */
  canEditB2bGst?: boolean;
  /** Listing house rules text from the host. */
  houseRulesText?: string | null;
  /** Refundable security deposit amount (in booking currency). */
  securityDepositAmount?: number | null;
  /** Host-authored security deposit notice text. */
  securityDepositNotice?: string | null;
  /** House rules / checkout checklist from the host guidebook. */
  guidebookCheckoutChecklistText?: string | null;
  /** House-rules body text from the listing. */
  guidebookTrashParkingText?: string | null;
  /** Nearby landmarks — useful for directions. */
  nearbyLandmarks?: string[];
}

/** Common `<style>` for both receipt and stay guide. Single source of truth. */
const PRINT_STYLE = `
  :root { color-scheme: light; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
         color: #0F172A; background: #FFFFFF; margin: 0; padding: 24px; line-height: 1.45; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 14px; margin: 18px 0 6px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; }
  h3 { font-size: 13px; margin: 12px 0 4px; color: #334155; }
  .muted { color: #64748B; font-size: 12px; }
  .brand { font-weight: 600; font-size: 16px; }
  .header { border-bottom: 2px solid #0F172A; padding-bottom: 12px; margin-bottom: 16px; display: flex; align-items: baseline; justify-content: space-between; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; }
  .row { display: flex; flex-direction: column; gap: 2px; padding: 8px 0; border-bottom: 1px solid #E2E8F0; }
  .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #64748B; font-weight: 500; }
  .value { font-size: 14px; color: #0F172A; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace; }
  .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 500; background: #ECFDF5; color: #047857; border: 1px solid #A7F3D0; }
  .section { margin-bottom: 14px; }
  .footer { margin-top: 24px; padding-top: 12px; border-top: 1px solid #E2E8F0; font-size: 11px; color: #64748B; }
  ul { margin: 6px 0 0; padding-left: 18px; }
  li { margin-bottom: 4px; font-size: 13px; }
  pre { white-space: pre-wrap; font-family: inherit; margin: 0; }
  @media print {
    @page { margin: 16mm; }
    body { padding: 0; }
    .no-print { display: none !important; }
  }
`;

function esc(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function printBtnHtml(): string {
  // TASK-1040770: never emit inline onclick="window.print()" — same-origin Blob/srcdoc documents
  // inherit strict `script-src 'self'` CSP from public/_headers. Click handlers are attached
  // programmatically via data-print-trigger inside openPrintableHtml / printViaHiddenIframe.
  return `<div class="no-print" style="margin: 16px 0;">
    <button type="button" data-print-trigger="true" style="padding: 10px 18px; border-radius: 8px; border: 1px solid #0F172A; background: #0F172A; color: white; font-weight: 600; cursor: pointer;">
      Print this page
    </button>
    <span class="muted" style="margin-left: 12px;">Use your browser's print dialog to save as PDF.</span>
  </div>`;
}

/**
 * Build a self-contained HTML document for the booking receipt / folio.
 * Pure function — no DOM access — so the build is unit-testable.
 */
export function buildReceiptHtml(args: StayGuidePrintArgs): string {
  const currency = args.currency ?? "INR";
  // `Number.isFinite` takes `unknown` and returns a plain `boolean` (not a `value is number`
  // type predicate), so it does not narrow `args.totalAmount` here — add an explicit `typeof`
  // check so TS can see `total` is a `number`, same runtime behavior as before.
  const total = typeof args.totalAmount === "number" && Number.isFinite(args.totalAmount) ? args.totalAmount : 0;
  const hasGstInvoicing = Boolean(args.gstInvoiceNumber?.trim() || args.canEditB2bGst);
  const totalLine = `<div class="row">
      <span class="label">${hasGstInvoicing ? "Total paid (incl. GST)" : "Total paid"}</span>
      <span class="value" style="font-weight:700;font-size:16px;">${esc(formatCurrency(total, { currency }))}</span>
    </div>`;
  const invoiceLine = args.gstInvoiceNumber
    ? `<div class="row">
        <span class="label">GST invoice number</span>
        <span class="value mono">${esc(args.gstInvoiceNumber)}</span>
      </div>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Stay Receipt — Booking #${esc(args.bookingId)} — ${esc(args.brandName)}</title>
<style>${PRINT_STYLE}</style>
</head>
<body>
<div class="header">
  <div>
    <div class="brand">${esc(args.brandName)}</div>
    <h1>Stay Receipt</h1>
  </div>
  <div style="text-align:right;">
    <div class="muted">Booking reference</div>
    <div class="value mono">#${esc(args.bookingId)}</div>
  </div>
</div>

<div class="section">
  <h2>Guest</h2>
  <div class="row">
    <span class="value">${esc(args.guestName ?? "Guest")}</span>
  </div>
</div>

<div class="section">
  <h2>Stay</h2>
  <div class="row">
    <span class="label">Property</span>
    <span class="value">${esc(args.propertyName)}</span>
  </div>
  <div class="row">
    <span class="label">Check-in</span>
    <span class="value">${esc(args.checkinDate)}${args.checkInTime ? ` · ${esc(args.checkInTime)}` : ""}</span>
  </div>
  <div class="row">
    <span class="label">Check-out</span>
    <span class="value">${esc(args.checkoutDate)}${args.checkOutTime ? ` · ${esc(args.checkOutTime)}` : ""}</span>
  </div>
  <div class="row">
    <span class="label">Duration</span>
    <span class="value">${esc(args.nights)} ${args.nights === 1 ? "night" : "nights"}</span>
  </div>
  <div class="row">
    <span class="label">Address</span>
    <span class="value">${esc(args.propertyAddress || "Address shared with host")}</span>
  </div>
</div>

<div class="section">
  <h2>Payment</h2>
  ${invoiceLine}
  ${totalLine}
  ${hasGstInvoicing ? `<p class="muted" style="margin-top:8px;">Accommodation is billed under SAC 9963 (hotel and similar accommodation services) as applicable for Indian GST.</p>` : ""}
</div>

<div class="section">
  <h2>Status</h2>
  <div class="row">
    <span class="value"><span class="pill">Confirmed</span> This receipt is your proof of booking. Present it on arrival.</span>
  </div>
</div>

${printBtnHtml()}

<div class="footer">
  Generated ${esc(new Date().toLocaleString("en-IN"))} · ${esc(args.brandName)} ·
  ${hasGstInvoicing ? "Keep this receipt for your records. GST invoicing follows the booking payment status." : "Keep this receipt for your records."}
</div>
</body>
</html>`;
}

/**
 * Build a self-contained HTML document for the printable Stay Guide (check-in
 * instructions, WiFi, directions, host contacts). Pure function for tests.
 */
export function buildStayGuideHtml(args: StayGuidePrintArgs): string {
  const wifiVisible = !!args.wifiVisible;
  const wifiName = (args.wifiName ?? "").trim();
  const wifiPassword = (args.wifiPassword ?? "").trim();
  const wifiBlock = (wifiVisible && (wifiName || wifiPassword))
    ? `<div class="section">
        <h2>WiFi</h2>
        ${wifiName ? `<div class="row"><span class="label">Network</span><span class="value mono">${esc(wifiName)}</span></div>` : ""}
        ${wifiPassword ? `<div class="row"><span class="label">Password</span><span class="value mono">${esc(wifiPassword)}</span></div>` : ""}
      </div>`
    : "";

  const checkinNotes = (args.checkinInstructions ?? "").trim();
  const listingHouseRules = (args.houseRulesText ?? "").trim();
  const depositAmount =
    typeof args.securityDepositAmount === "number" &&
    Number.isFinite(args.securityDepositAmount) &&
    args.securityDepositAmount > 0
      ? args.securityDepositAmount
      : null;
  const depositNotice = (args.securityDepositNotice ?? "").trim();
  const depositLine = depositAmount !== null || depositNotice
    ? `<div class="row"><span class="label">Security deposit</span>${depositAmount !== null ? `<span class="value" style="font-weight:600;">${esc(formatCurrency(depositAmount, { currency: args.currency ?? "INR" }))}</span>` : ""}${depositNotice ? `<pre>${esc(depositNotice)}</pre>` : ""}</div>`
    : "";
  const checkoutList = (args.guidebookCheckoutChecklistText ?? "").trim();
  const parkingList = (args.guidebookTrashParkingText ?? "").trim();
  const houseRulesBlock = (checkinNotes || listingHouseRules || depositLine || checkoutList || parkingList)
    ? `<div class="section">
        <h2>House rules &amp; check-out</h2>
        ${depositLine}
        ${listingHouseRules ? `<div class="row"><span class="label">House rules</span><pre>${esc(listingHouseRules)}</pre></div>` : ""}
        ${checkinNotes ? `<div class="row"><pre>${esc(checkinNotes)}</pre></div>` : ""}
        ${checkoutList ? `<div class="row"><span class="label">Check-out checklist</span><pre>${esc(checkoutList)}</pre></div>` : ""}
        ${parkingList ? `<div class="row"><span class="label">Trash &amp; parking</span><pre>${esc(parkingList)}</pre></div>` : ""}
      </div>`
    : "";

  const mapsLink = resolveGoogleMapsLink({
    googleMapsUrl: args.googleMapsUrl,
    latitude: args.propertyLatitude,
    longitude: args.propertyLongitude,
    propertyName: args.propertyName,
    propertyAddress: args.propertyAddress,
  });
  const mapsHref = mapsLink.href;
  const isApproxMapsPin = mapsLink.precision === "approx";
  const directionsBlock = (args.propertyAddress || mapsHref)
    ? `<div class="section">
        <h2>Directions</h2>
        <div class="row">
          ${args.propertyAddress ? `<span class="value">${esc(args.propertyAddress)}</span>` : ""}
          ${mapsHref ? `<a href="${esc(mapsHref)}" target="_blank" rel="noopener noreferrer" data-maps-precision="${esc(mapsLink.precision)}" class="muted" style="margin-top:4px;display:inline-block;">Open in Google Maps →</a>` : ""}
          ${isApproxMapsPin ? `<span class="muted" data-testid="stay-guide-maps-approx-hint" style="margin-top:2px;display:block;">Approximate area — exact pin not set by host</span>` : ""}
        </div>
        ${args.nearbyLandmarks?.length ? `<h3>Nearby</h3><ul>${args.nearbyLandmarks.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
      </div>`
    : "";

  const hostPhone = (args.propertyPhone ?? "").trim() || (args.fallbackPhone ?? "").trim();
  const hostEmail = (args.fallbackEmail ?? "").trim();
  const contactsBlock = (hostPhone || hostEmail)
    ? `<div class="section">
        <h2>Host contacts</h2>
        ${hostPhone ? `<div class="row"><span class="label">Phone / WhatsApp</span><span class="value mono">${esc(hostPhone)}</span></div>` : ""}
        ${hostEmail ? `<div class="row"><span class="label">Email</span><span class="value mono">${esc(hostEmail)}</span></div>` : ""}
      </div>`
    : "";

  const checkInTime = (args.checkInTime ?? "").trim();
  const checkOutTime = (args.checkOutTime ?? "").trim();

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Stay Guide — Booking #${esc(args.bookingId)} — ${esc(args.brandName)}</title>
<style>${PRINT_STYLE}</style>
</head>
<body>
<div class="header">
  <div>
    <div class="brand">${esc(args.brandName)}</div>
    <h1>Stay Guide</h1>
    <div class="muted">Everything you need for a smooth arrival and check-out.</div>
  </div>
  <div style="text-align:right;">
    <div class="muted">Booking reference</div>
    <div class="value mono">#${esc(args.bookingId)}</div>
  </div>
</div>

<div class="section">
  <h2>Quick reference</h2>
  <div class="grid">
    <div class="row"><span class="label">Property</span><span class="value">${esc(args.propertyName)}</span></div>
    <div class="row"><span class="label">Guest</span><span class="value">${esc(args.guestName ?? "Guest")}</span></div>
    <div class="row"><span class="label">Check-in</span><span class="value">${esc(args.checkinDate)}${checkInTime ? ` · ${esc(checkInTime)}` : ""}</span></div>
    <div class="row"><span class="label">Check-out</span><span class="value">${esc(args.checkoutDate)}${checkOutTime ? ` · ${esc(checkOutTime)}` : ""}</span></div>
  </div>
</div>

${wifiBlock}
${houseRulesBlock}
${directionsBlock}
${contactsBlock}

${printBtnHtml()}

<div class="footer">
  Generated ${esc(new Date().toLocaleString("en-IN"))} · ${esc(args.brandName)} ·
  Save this page or print it to keep the details at hand during your stay.
</div>
</body>
</html>`;
}

const BLOB_REVOKE_DELAY_MS = 60_000;

function bindPrintTriggers(win: Window | null | undefined): void {
  if (!win) return;
  try {
    const doc = win.document;
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    const triggers = doc.querySelectorAll<HTMLElement>("[data-print-trigger]");
    triggers.forEach((btn) => {
      if (btn.getAttribute("data-print-bound") === "true") return;
      btn.setAttribute("data-print-bound", "true");
      btn.addEventListener("click", () => {
        try {
          win.focus();
          win.print();
        } catch {
          /* ignore */
        }
      });
    });
  } catch {
    /* ignore cross-window document access errors */
  }
}

function printViaHiddenIframe(html: string): Window | null {
  if (typeof document === "undefined" || !document.body) return null;
  try {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.setAttribute("data-atlas-print-frame", "true");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";
    document.body.appendChild(iframe);

    const frameWin = iframe.contentWindow;
    const cleanup = () => {
      try {
        iframe.remove();
      } catch {
        /* ignore */
      }
    };
    const triggerPrint = () => {
      bindPrintTriggers(frameWin);
      try {
        frameWin?.focus();
        frameWin?.print();
      } catch {
        /* ignore */
      } finally {
        setTimeout(cleanup, BLOB_REVOKE_DELAY_MS);
      }
    };

    if (typeof iframe.srcdoc === "string") {
      iframe.addEventListener("load", triggerPrint, { once: true });
      iframe.srcdoc = html;
      return frameWin;
    }

    if (typeof Blob !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      iframe.addEventListener(
        "load",
        () => {
          triggerPrint();
          if (typeof URL.revokeObjectURL === "function") {
            setTimeout(() => {
              try {
                URL.revokeObjectURL(blobUrl);
              } catch {
                /* ignore */
              }
            }, BLOB_REVOKE_DELAY_MS);
          }
        },
        { once: true },
      );
      iframe.src = blobUrl;
      return frameWin;
    }

    cleanup();
    return null;
  } catch {
    return null;
  }
}

/**
 * Open a new window containing the given HTML via a Blob URL so iOS Safari and
 * modern browsers never get stuck on an empty `about:blank` tab (which happens
 * when `window.open("", "_blank", "noopener,noreferrer")` detaches the window
 * handle). Revokes the Blob URL after 60s and falls back to an invisible print
 * iframe if pop-ups are blocked or Blob URLs are unavailable.
 *
 * Returns the opened window (or fallback iframe window) when successful; null
 * when SSR or blocked completely.
 */
export function openPrintableHtml(html: string): Window | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null;

  const canUseBlobUrl =
    typeof Blob !== "undefined" &&
    typeof URL !== "undefined" &&
    typeof URL.createObjectURL === "function";

  if (canUseBlobUrl) {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const blobUrl = URL.createObjectURL(blob);
    const win = window.open(blobUrl, "_blank");
    if (win) {
      if (typeof URL.revokeObjectURL === "function") {
        setTimeout(() => {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            /* ignore */
          }
        }, BLOB_REVOKE_DELAY_MS);
      }
      // Best-effort: bind the in-page print trigger programmatically (CSP-safe) and trigger print
      // once the Blob document finishes loading. Guests on iOS Safari or desktop can always tap
      // the in-page button too.
      try {
        const onWindowReady = () => {
          bindPrintTriggers(win);
          try {
            win.focus();
            win.print();
          } catch {
            /* pop-up sandboxed or print suppressed; user can still use the in-page button */
          }
        };
        if (win.document?.readyState === "complete") {
          bindPrintTriggers(win);
        }
        win.addEventListener?.("load", onWindowReady, { once: true });
      } catch {
        /* ignore cross-window listener errors */
      }
      return win;
    }

    if (typeof URL.revokeObjectURL === "function") {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        /* ignore */
      }
    }
    return printViaHiddenIframe(html);
  }

  return printViaHiddenIframe(html);
}