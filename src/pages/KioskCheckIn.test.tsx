import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from "vitest";
import KioskCheckIn from "./KioskCheckIn";
import { settle } from "../test/settle";

const sampleDetails = {
  bookingRef: "ATL-9988",
  listingName: "Monsoon Villa 402",
  guestName: "Aryan Patel",
  checkinDate: "2026-11-25",
  checkoutDate: "2026-11-28",
  checkinTime: "14:00",
  checkoutTime: "11:00",
  doorCode: "782190",
  wifiName: "MonsoonGuest",
  wifiPassword: "safePassword123",
  houseRulesText: "Quiet hours 10 PM to 7 AM.",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderKioskAt(path = "/kiosk") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/kiosk/:bookingRef" element={<KioskCheckIn />} />
        <Route path="/kiosk" element={<KioskCheckIn />} />
      </Routes>
    </MemoryRouter>,
  );
}

function restoreOwnProperty(
  target: object,
  key: PropertyKey,
  descriptor: PropertyDescriptor | undefined,
) {
  if (descriptor) {
    Object.defineProperty(target, key, descriptor);
  } else {
    Reflect.deleteProperty(target, key);
  }
}

describe("KioskCheckIn Component", () => {
  let originalMediaDevices: PropertyDescriptor | undefined;
  let originalSetPointerCapture: PropertyDescriptor | undefined;
  let originalCreateObjectUrl: PropertyDescriptor | undefined;
  let spiedCreateObjectUrl = false;

  beforeEach(() => {
    window.localStorage.setItem("atlas_kiosk_key", "test-kiosk-key");
    vi.stubGlobal("fetch", vi.fn());
    originalMediaDevices = Object.getOwnPropertyDescriptor(global.navigator, "mediaDevices");
    originalSetPointerCapture = Object.getOwnPropertyDescriptor(
      HTMLCanvasElement.prototype,
      "setPointerCapture",
    );
    originalCreateObjectUrl = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    // Mock navigator.mediaDevices.getUserMedia
    Object.defineProperty(global.navigator, "mediaDevices", {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        }),
      },
      writable: true,
      configurable: true,
    });
    // Mock URL.createObjectURL on the existing URL constructor
    if (typeof URL.createObjectURL === "undefined") {
      spiedCreateObjectUrl = false;
      URL.createObjectURL = vi.fn(() => "blob:mock-kiosk-id-image");
    } else {
      spiedCreateObjectUrl = true;
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-kiosk-id-image");
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    restoreOwnProperty(HTMLCanvasElement.prototype, "setPointerCapture", originalSetPointerCapture);
    restoreOwnProperty(global.navigator, "mediaDevices", originalMediaDevices);
    if (!spiedCreateObjectUrl) {
      restoreOwnProperty(URL, "createObjectURL", originalCreateObjectUrl);
    }
    window.localStorage.removeItem("atlas_kiosk_key");
  });

  test("renders welcome screen on /kiosk and transitions to lookup on touch", async () => {
    renderKioskAt("/kiosk");

    expect(screen.getByTestId("kiosk-welcome-screen")).toBeInTheDocument();
    expect(screen.getByText("Express Self Check-In Kiosk")).toBeInTheDocument();

    const beginBtn = screen.getByTestId("kiosk-begin-btn");
    fireEvent.click(beginBtn);

    expect(screen.getByTestId("kiosk-lookup-screen")).toBeInTheDocument();
    expect(screen.getByTestId("kiosk-ref-input")).toBeInTheDocument();
  });

  test("pre-fills booking reference when opened at /kiosk/:bookingRef", async () => {
    renderKioskAt("/kiosk/ATL-9988");

    expect(screen.getByTestId("kiosk-lookup-screen")).toBeInTheDocument();
    const input = screen.getByTestId("kiosk-ref-input") as HTMLInputElement;
    expect(input.value).toBe("ATL-9988");
  });

  test("lookup displays error on 404 booking not found", async () => {
    (global.fetch as Mock).mockResolvedValueOnce(jsonResponse({ error: "NotFound" }, 404));

    renderKioskAt("/kiosk");
    fireEvent.click(screen.getByTestId("kiosk-begin-btn"));

    const input = screen.getByTestId("kiosk-ref-input");
    fireEvent.change(input, { target: { value: "INVALID-REF" } });
    fireEvent.change(screen.getByTestId("kiosk-lastname-input"), { target: { value: "Patel" } });

    fireEvent.click(screen.getByTestId("kiosk-lookup-submit"));
    await settle();

    expect(screen.getByText(/Booking not found/i)).toBeInTheDocument();
  });

  test("full check-in flow: lookup -> camera ID scan -> house rules signature -> access pass", async () => {
    // 1. Mock lookup response
    (global.fetch as Mock)
      .mockResolvedValueOnce(jsonResponse(sampleDetails, 200)) // lookup
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200)) // id upload
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200)) // rules accept
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200)) // complete
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200)); // extra fetch

    // Mock HTMLCanvasElement getContext and toBlob for both capture and signature
    const mockCtx = {
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      clearRect: vi.fn(),
      drawImage: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(mockCtx as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob(["mock-image-bytes"], { type: "image/jpeg" }));
    });
    Object.defineProperty(HTMLCanvasElement.prototype, "setPointerCapture", {
      value: vi.fn(),
      writable: true,
      configurable: true,
    });

    renderKioskAt("/kiosk/ATL-9988");

    fireEvent.change(screen.getByTestId("kiosk-lastname-input"), { target: { value: "Patel" } });
    // Submit lookup
    fireEvent.click(screen.getByTestId("kiosk-lookup-submit"));
    await settle();

    // Now in ID scan step
    expect(screen.getByTestId("kiosk-id-scan-screen")).toBeInTheDocument();
    expect(screen.getByText(/Verify Government ID/i)).toBeInTheDocument();

    const captureBtn = screen.getByTestId("kiosk-capture-btn");
    expect(captureBtn).toBeInTheDocument();

    fireEvent.click(captureBtn);
    await settle();

    const confirmIdBtn = screen.getByTestId("kiosk-id-confirm-btn");
    expect(confirmIdBtn).toBeInTheDocument();
    fireEvent.click(confirmIdBtn);

    // Now in House Rules step
    expect(screen.getByTestId("kiosk-rules-screen")).toBeInTheDocument();
    expect(screen.getByText(/House Rules & Terms/i)).toBeInTheDocument();

    // Simulate drawing on canvas signature pad
    const canvas = screen.getByTestId("kiosk-signature-pad");

    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 30, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 50, clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(canvas);

    // Confirm rules and finalize
    const confirmRulesBtn = screen.getByTestId("kiosk-rules-confirm-btn");
    expect(confirmRulesBtn).not.toBeDisabled();
    fireEvent.click(confirmRulesBtn);
    await settle();

    // Now in Pass screen
    expect(screen.getByTestId("kiosk-pass-screen")).toBeInTheDocument();
    expect(screen.getByText("Monsoon Villa 402")).toBeInTheDocument();
    expect(screen.getByText("782190")).toBeInTheDocument();
    expect(screen.getByText(/MonsoonGuest/i)).toBeInTheDocument();

    // Return to welcome
    fireEvent.click(screen.getByTestId("kiosk-done-btn"));
    expect(screen.getByTestId("kiosk-welcome-screen")).toBeInTheDocument();
  });

  test("HSL-118: two-sided ID capture sends X-Kiosk-Key on BOTH front and back id-document uploads and completes check-in", async () => {
    const kioskCalls: Array<{ url: string; headers: Record<string, string> }> = [];
    (global.fetch as Mock).mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (url.includes("kiosk=true")) {
        kioskCalls.push({ url, headers });
        if (headers["X-Kiosk-Key"] !== "test-kiosk-key") {
          return jsonResponse({ error: "NotFound" }, 404);
        }
      }
      if (url.includes("/scan-id")) {
        return jsonResponse(
          {
            documentType: "aadhaar_front",
            fullName: "Aryan Patel",
            maskedIdNumber: "XXXX-XXXX-4321",
            confidenceScore: 0.95,
            warnings: [],
          },
          200,
        );
      }
      if (url.includes("/id-document")) {
        return jsonResponse({ ok: true }, 200);
      }
      if (url.includes("/damage-waiver/sign")) {
        return jsonResponse({ signed: true }, 200);
      }
      if (url.includes("/accept-house-rules")) {
        return jsonResponse({ ok: true }, 200);
      }
      if (url.includes("/complete")) {
        return jsonResponse(
          {
            checkedIn: true,
            accessReleased: true,
            bunkLabel: "Bunk 2A",
            doorCode: "782190",
          },
          200,
        );
      }
      return jsonResponse(sampleDetails, 200);
    });

    const mockCtx = {
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      clearRect: vi.fn(),
      drawImage: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(mockCtx as never);
    Object.defineProperty(HTMLCanvasElement.prototype, "setPointerCapture", {
      value: vi.fn(),
      writable: true,
      configurable: true,
    });

    renderKioskAt("/kiosk/ATL-9988");
    fireEvent.change(screen.getByTestId("kiosk-lastname-input"), { target: { value: "Patel" } });
    fireEvent.click(screen.getByTestId("kiosk-lookup-submit"));
    await settle();

    // Open guided two-sided ID scanner
    fireEvent.click(screen.getByTestId("kiosk-guided-scanner-btn"));
    fireEvent.click(screen.getByTestId("id-scan-choose-aadhaar"));

    const frontFile = new File(["front-bytes"], "aadhaar-front.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByTestId("id-scan-file-input"), { target: { files: [frontFile] } });
    await settle();

    const backFile = new File(["back-bytes"], "aadhaar-back.jpg", { type: "image/jpeg" });
    fireEvent.change(screen.getByTestId("id-scan-file-input"), { target: { files: [backFile] } });
    await settle();

    // Confirm scanned front+back in dialog
    fireEvent.click(screen.getByTestId("id-scan-confirm"));
    await settle();

    // Confirm ID photo and move to House Rules
    fireEvent.click(screen.getByTestId("kiosk-id-confirm-btn"));
    const canvas = screen.getByTestId("kiosk-signature-pad");
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 30, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 50, clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(canvas);

    fireEvent.click(screen.getByTestId("kiosk-rules-confirm-btn"));
    await settle();

    // Verify both front and back uploads fired with X-Kiosk-Key and check-in succeeded
    const frontUpload = kioskCalls.find((c) => c.url.includes("/id-document") && !c.url.includes("side=back"));
    const backUpload = kioskCalls.find((c) => c.url.includes("/id-document") && c.url.includes("side=back"));
    expect(frontUpload).toBeDefined();
    expect(backUpload).toBeDefined();
    expect(frontUpload?.headers["X-Kiosk-Key"]).toBe("test-kiosk-key");
    expect(backUpload?.headers["X-Kiosk-Key"]).toBe("test-kiosk-key");
    expect(kioskCalls.every((c) => c.headers["X-Kiosk-Key"] === "test-kiosk-key")).toBe(true);
    expect(screen.getByTestId("kiosk-pass-screen")).toBeInTheDocument();
    expect(screen.getByTestId("kiosk-pass-heading")).toHaveTextContent("You Are Checked In!");
  });

  test("GCP-050: shows extra-guest charge line on the kiosk done screen when complete returns extraGuestChargeInr", async () => {
    (global.fetch as Mock).mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/damage-waiver/sign")) return jsonResponse({ ok: true }, 200);
      if (url.includes("/accept-house-rules")) return jsonResponse({ ok: true }, 200);
      if (url.includes("/complete")) {
        return jsonResponse(
          {
            message: "Check-in complete.",
            checkedIn: true,
            accessReleased: true,
            doorCode: "782190",
            extraGuestChargeInr: 1500,
            extraGuestsPendingApproval: 1,
          },
          200,
        );
      }
      return jsonResponse({ ...sampleDetails, extraGuestChargeInr: 1500, extraGuestsPendingApproval: 1 }, 200);
    });

    const mockCtx = {
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      clearRect: vi.fn(),
      drawImage: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(mockCtx as never);
    Object.defineProperty(HTMLCanvasElement.prototype, "setPointerCapture", {
      value: vi.fn(),
      writable: true,
      configurable: true,
    });

    renderKioskAt("/kiosk/ATL-9988");
    fireEvent.change(screen.getByTestId("kiosk-lastname-input"), { target: { value: "Patel" } });
    fireEvent.click(screen.getByTestId("kiosk-lookup-submit"));
    await settle();

    fireEvent.click(screen.getByTestId("kiosk-id-skip-btn"));
    const canvas = screen.getByTestId("kiosk-signature-pad");
    fireEvent.pointerDown(canvas, { clientX: 20, clientY: 30, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 50, clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(canvas);
    fireEvent.click(screen.getByTestId("kiosk-rules-confirm-btn"));
    await settle();

    const chargeLine = screen.getByTestId("checkin-extra-guest-charge");
    expect(chargeLine).toHaveTextContent("₹1,500");
    expect(chargeLine).toHaveTextContent(/Extra guest charge/i);
  });
});
