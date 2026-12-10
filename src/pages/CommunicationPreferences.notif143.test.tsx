import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import CommunicationPreferences from "./CommunicationPreferences";
import { settle } from "../test/settle";

vi.mock("@/components/SEO", () => ({ default: () => null }));
vi.mock("@/tenant/displayBrand", () => ({ getTenantBrandName: () => "Test Brand" }));
vi.mock("@/api/client", () => ({ buildApiUrl: (path: string) => path, getApiHeaders: () => ({}) }));

const consent = { purposes: [] };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function renderPage() {
  render(
    <MemoryRouter initialEntries={["/preferences/tok-143"]}>
      <Routes>
        <Route path="/preferences/:guestToken" element={<CommunicationPreferences />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("NOTIF-143 per-channel marketing switches and STOP preservation", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test("shows WhatsApp, Email, SMS separately; saving without touching stopped WhatsApp omits marketingWhatsApp", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("guest-consent")) return json(consent);
      if (init?.method === "POST") return json({ ok: true });
      return json({
        transactional: true,
        checkInCheckoutReminders: true,
        postStayReviewRequest: true,
        promotionalOffers: true,
        marketingWhatsApp: false, // guest previously sent STOP
        marketingEmail: true,
        marketingSms: true,
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    await settle();

    expect(screen.getByTestId("marketing-whatsapp-toggle")).not.toBeChecked();
    expect(screen.getByTestId("marketing-email-toggle")).toBeChecked();
    expect(screen.getByTestId("marketing-sms-toggle")).toBeChecked();
    expect(screen.getByText(/Stopped \(for example via STOP or unsubscribe\)/)).toBeInTheDocument();

    // Toggle review request off and save — must NOT re-enable WhatsApp
    fireEvent.click(screen.getByTestId("review-request-toggle"));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await settle();

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(postCall).toBeTruthy();
    const postedBody = JSON.parse(postCall![1]!.body as string);
    expect(postedBody.postStayReviewRequest).toBe(false);
    expect(postedBody.marketingWhatsApp).toBeUndefined();
    expect(postedBody.marketingEmail).toBeUndefined();
    expect(postedBody.marketingSms).toBeUndefined();
  });

  test("explicitly toggling WhatsApp on includes marketingWhatsApp: true in POST body", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("guest-consent")) return json(consent);
      if (init?.method === "POST") return json({ ok: true });
      return json({
        transactional: true,
        checkInCheckoutReminders: true,
        postStayReviewRequest: true,
        promotionalOffers: true,
        marketingWhatsApp: false,
        marketingEmail: true,
        marketingSms: true,
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();
    await settle();

    fireEvent.click(screen.getByTestId("marketing-whatsapp-toggle"));
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await settle();

    const postCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    const postedBody = JSON.parse(postCall![1]!.body as string);
    expect(postedBody.marketingWhatsApp).toBe(true);
    expect(postedBody.marketingEmail).toBeUndefined();
    expect(postedBody.marketingSms).toBeUndefined();
  });
});
