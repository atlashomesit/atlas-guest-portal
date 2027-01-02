import { afterEach, describe, expect, test, vi } from "vitest";
import {
  buildReceiptHtml,
  buildStayGuideHtml,
  openPrintableHtml,
  type StayGuidePrintArgs,
} from "./StayGuidePrint";

const baseArgs: StayGuidePrintArgs = {
  bookingId: 102057,
  guestName: "Anita Tester",
  propertyName: "Lakeview Villa",
  listingName: "Lakeview Villa — Premium Suite",
  checkinDate: "2026-10-12",
  checkoutDate: "2026-10-15",
  nights: 3,
  propertyAddress: "12 Lake View Road, Hyderabad",
  propertyPhone: "+919999999999",
  checkInTime: "14:00",
  checkOutTime: "11:00",
  wifiVisible: true,
  wifiName: "Lakeview Guest",
  wifiPassword: "Welcome2026",
  checkinInstructions: "Self check-in. Lockbox code shared on arrival day.",
  brandName: "Atlas Stays",
  fallbackPhone: "+918000000000",
  fallbackEmail: "support@atlaspms.in",
  currency: "INR",
  totalAmount: 18499,
  gstInvoiceNumber: "ATL-INV-9001",
  guidebookCheckoutChecklistText: "Strip beds. Take out trash. Return keys.",
  guidebookTrashParkingText: "Bins behind the kitchen door. One parking spot on the right.",
  nearbyLandmarks: ["Lake Park — 5 min walk", "Cafe Lotus — 200 m"],
};

describe("StayGuidePrint — TASK-102057 receipt + stay guide", () => {
  test("receipt html carries booking id, brand, dates and total", () => {
    const html = buildReceiptHtml(baseArgs);
    expect(html).toContain("Stay Receipt");
    expect(html).toContain("Atlas Stays");
    expect(html).toContain("#102057");
    expect(html).toContain("Anita Tester");
    expect(html).toContain("2026-10-12");
    expect(html).toContain("2026-10-15");
    expect(html).toContain("3 nights");
    expect(html).toContain("12 Lake View Road, Hyderabad");
    expect(html).toContain("ATL-INV-9001");
    expect(html).toContain("₹18,499");
    expect(html).toContain("@media print");
  });

  test("receipt html escapes user-supplied property name to block injection", () => {
    const xss: StayGuidePrintArgs = {
      ...baseArgs,
      propertyName: "<script>alert('xss')</script>",
    };
    const html = buildReceiptHtml(xss);
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
  });

  test("stay guide html carries WiFi, house rules, directions and host contacts", () => {
    const html = buildStayGuideHtml(baseArgs);
    expect(html).toContain("Stay Guide");
    expect(html).toContain("Lakeview Guest");
    expect(html).toContain("Welcome2026");
    expect(html).toContain("Self check-in. Lockbox code shared on arrival day.");
    expect(html).toContain("12 Lake View Road, Hyderabad");
    expect(html).toContain("maps/search/?api=1");
    expect(html).toContain("Lake Park");
    expect(html).toContain("Strip beds.");
    expect(html).toContain("Bins behind the kitchen door");
    expect(html).toContain("+919999999999");
    expect(html).toContain("support@atlaspms.in");
    expect(html).toContain("@media print");
  });

  test("stay guide hides WiFi block when wifiVisible is false", () => {
    const html = buildStayGuideHtml({ ...baseArgs, wifiVisible: false });
    expect(html).not.toContain("Lakeview Guest");
    expect(html).not.toContain("Welcome2026");
    expect(html).not.toMatch(/<h2>\s*WiFi\s*<\/h2>/i);
  });

  test("stay guide falls back to tenant email/phone when property phone missing", () => {
    const html = buildStayGuideHtml({
      ...baseArgs,
      propertyPhone: "",
      fallbackPhone: "+918000000000",
      fallbackEmail: "support@atlaspms.in",
    });
    expect(html).toContain("+918000000000");
    expect(html).toContain("support@atlaspms.in");
  });

  test("stay guide still renders when only directions are present", () => {
    const html = buildStayGuideHtml({
      ...baseArgs,
      checkinInstructions: "",
      guidebookCheckoutChecklistText: "",
      guidebookTrashParkingText: "",
      wifiVisible: false,
      wifiName: undefined,
      wifiPassword: undefined,
      nearbyLandmarks: undefined,
    });
    expect(html).toContain("12 Lake View Road, Hyderabad");
    expect(html).toContain("Stay Guide");
  });

  test("TASK-10300080: receipt html omits GST invoice note and SAC 9963 copy when host is unregistered", () => {
    const unregisteredArgs: StayGuidePrintArgs = {
      ...baseArgs,
      gstInvoiceNumber: null,
      canEditB2bGst: false,
    };
    const html = buildReceiptHtml(unregisteredArgs);
    expect(html).toContain("Total paid");
    expect(html).not.toContain("incl. GST");
    expect(html).not.toContain("SAC 9963");
    expect(html).not.toContain("GST invoicing follows");
    expect(html).toContain("Keep this receipt for your records.");
  });

  test("TASK-10300080: receipt html includes GST invoice note when canEditB2bGst is true or gstInvoiceNumber is present", () => {
    const canEditHtml = buildReceiptHtml({
      ...baseArgs,
      gstInvoiceNumber: null,
      canEditB2bGst: true,
    });
    expect(canEditHtml).toContain("Total paid (incl. GST)");
    expect(canEditHtml).toContain("GST invoicing follows the booking payment status.");
    expect(canEditHtml).toContain("SAC 9963");

    const invNumHtml = buildReceiptHtml({
      ...baseArgs,
      gstInvoiceNumber: "ATL-INV-9001",
      canEditB2bGst: false,
    });
    expect(invNumHtml).toContain("ATL-INV-9001");
    expect(invNumHtml).toContain("GST invoicing follows the booking payment status.");
  });

  test("stay guide html includes escaped houseRulesText and security deposit when provided", () => {
    const html = buildStayGuideHtml({
      ...baseArgs,
      houseRulesText: "No loud music after 10 PM.\n<script>bad()</script>",
      securityDepositAmount: 10000,
      securityDepositNotice: "Refundable ₹10,000 collected at check-in.",
    });
    expect(html).toContain("No loud music after 10 PM.");
    expect(html).not.toContain("<script>bad()");
    expect(html).toContain("&lt;script&gt;bad()");
    expect(html).toContain("₹10,000");
    expect(html).toContain("Refundable ₹10,000 collected at check-in.");
  });

  test("TASK-1040770: receipt and stay guide HTML emit data-print-trigger with zero inline onclick handlers (CSP script-src 'self')", () => {
    const receiptHtml = buildReceiptHtml(baseArgs);
    const guideHtml = buildStayGuideHtml(baseArgs);

    for (const html of [receiptHtml, guideHtml]) {
      expect(html).not.toMatch(/\bonclick\s*=/i);
      expect(html).toContain('data-print-trigger="true"');
    }
  });
});

describe("openPrintableHtml — iOS Safari Blob URL & iframe fallback", () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    Object.defineProperty(URL, "createObjectURL", {
      value: originalCreateObjectURL,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: originalRevokeObjectURL,
      configurable: true,
      writable: true,
    });
    document.querySelectorAll('iframe[data-atlas-print-frame="true"]').forEach((el) => el.remove());
  });

  test("opens a text/html Blob URL without noopener,noreferrer and revokes it after 60s", async () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => "blob:https://stay.example/print-guide-1");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true, writable: true });

    const loadHandlers: Array<() => void> = [];
    const fakeWin = {
      focus: vi.fn(),
      print: vi.fn(),
      addEventListener: vi.fn((event: string, cb: () => void) => {
        if (event === "load") loadHandlers.push(cb);
      }),
    } as unknown as Window;
    const openSpy = vi.spyOn(window, "open").mockReturnValue(fakeWin);

    const html = buildStayGuideHtml(baseArgs);
    const result = openPrintableHtml(html);

    expect(result).toBe(fakeWin);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blobArg = createObjectURL.mock.calls[0][0] as Blob;
    expect(blobArg).toBeInstanceOf(Blob);
    expect(blobArg.type).toContain("text/html");
    expect(await blobArg.text()).toBe(html);

    // Must open the Blob URL directly and NEVER pass "" or "noopener,noreferrer"
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith("blob:https://stay.example/print-guide-1", "_blank");
    expect(openSpy.mock.calls[0][0]).not.toBe("");
    expect(openSpy.mock.calls[0][2]).toBeUndefined();

    // Load callback triggers print
    expect(loadHandlers).toHaveLength(1);
    loadHandlers[0]();
    expect(fakeWin.focus).toHaveBeenCalledTimes(1);
    expect(fakeWin.print).toHaveBeenCalledTimes(1);

    // Blob URL stays alive before 60s and is revoked at 60s
    vi.advanceTimersByTime(59_999);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:https://stay.example/print-guide-1");
  });

  test("falls back to an invisible print iframe and immediately revokes Blob URL when window.open is blocked", () => {
    const createObjectURL = vi.fn(() => "blob:https://stay.example/blocked-popup");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true, writable: true });
    vi.spyOn(window, "open").mockReturnValue(null);

    const html = "<!doctype html><html><body><h1>Stay Guide</h1></body></html>";
    const result = openPrintableHtml(html);

    expect(revokeObjectURL).toHaveBeenCalledWith("blob:https://stay.example/blocked-popup");
    const iframe = document.querySelector('iframe[data-atlas-print-frame="true"]') as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    expect(iframe?.srcdoc).toBe(html);
    expect(result).toBe(iframe?.contentWindow ?? null);
  });

  test("TASK-1040770: binds click handler programmatically to [data-print-trigger] so clicking Print invokes win.print()", () => {
    const createObjectURL = vi.fn(() => "blob:https://stay.example/print-csp-safe");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true, writable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true, writable: true });

    const html = buildStayGuideHtml(baseArgs);
    const popupDoc = new DOMParser().parseFromString(html, "text/html");
    const loadHandlers: Array<() => void> = [];
    const fakeWin = {
      document: popupDoc,
      focus: vi.fn(),
      print: vi.fn(),
      addEventListener: vi.fn((event: string, cb: () => void) => {
        if (event === "load") loadHandlers.push(cb);
      }),
    } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(fakeWin);

    openPrintableHtml(html);
    expect(loadHandlers).toHaveLength(1);
    loadHandlers[0]();
    expect(fakeWin.print).toHaveBeenCalledTimes(1);

    const printBtn = popupDoc.querySelector<HTMLButtonElement>("[data-print-trigger]");
    expect(printBtn).not.toBeNull();
    expect(printBtn?.getAttribute("onclick")).toBeNull();
    printBtn?.click();
    expect(fakeWin.focus).toHaveBeenCalledTimes(2);
    expect(fakeWin.print).toHaveBeenCalledTimes(2);
  });
});