import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi, type Mock } from "vitest";
import GuestGuidebook from "./GuestGuidebook";
import { settle } from "../test/settle";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const fetchMock = () => global.fetch as Mock;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("GuestGuidebook WhatsApp capture & DPDP consent (CRM-150)", () => {
  test("renders dismissible capture card with UNCHECKED consent checkbox when guestHasDeliverablePhone is false", async () => {
    fetchMock().mockResolvedValueOnce(json({ phoneSaved: true, marketingWhatsAppOptIn: false }));

    render(
      <GuestGuidebook
        appliances="Geyser switch is beside the bathroom door."
        bookingRef="ATL-7001"
        token="signed-tok-1"
        guestHasDeliverablePhone={false}
        marketingWhatsAppOptIn={false}
      />,
    );

    expect(screen.getByTestId("guidebook-whatsapp-capture-card")).toBeInTheDocument();
    const consent = screen.getByTestId("guidebook-marketing-optin") as HTMLInputElement;
    expect(consent).not.toBeChecked();
    expect(consent).not.toBeRequired();

    fireEvent.change(screen.getByTestId("guidebook-whatsapp-phone"), {
      target: { value: "9876543210" },
    });
    fireEvent.click(screen.getByTestId("guidebook-whatsapp-submit"));
    await settle();

    const call = fetchMock().mock.calls.find(([u]) =>
      String(u).includes("/api/public/checkin/ATL-7001/direct-contact"),
    );
    expect(call).toBeDefined();
    expect(String(call![0])).toContain("t=signed-tok-1");
    const sent = JSON.parse(String((call![1] as RequestInit).body));
    expect(sent.guestPhone).toBe("9876543210");
    expect(sent.marketingWhatsAppOptIn).toBe(false);
    expect(screen.getByTestId("guidebook-whatsapp-saved")).toBeInTheDocument();
  });

  test("sends marketingWhatsAppOptIn: true only when guest explicitly ticks the checkbox", async () => {
    fetchMock().mockResolvedValueOnce(json({ phoneSaved: true, marketingWhatsAppOptIn: true }));

    render(
      <GuestGuidebook
        bookingRef="ATL-7002"
        token="signed-tok-2"
        guestHasDeliverablePhone={false}
        marketingWhatsAppOptIn={false}
      />,
    );

    const consent = screen.getByTestId("guidebook-marketing-optin") as HTMLInputElement;
    expect(consent).not.toBeChecked();
    fireEvent.change(screen.getByTestId("guidebook-whatsapp-phone"), {
      target: { value: "+919876543211" },
    });
    fireEvent.click(consent);
    expect(consent).toBeChecked();

    fireEvent.click(screen.getByTestId("guidebook-whatsapp-submit"));
    await settle();

    const call = fetchMock().mock.calls.find(([u]) =>
      String(u).includes("/api/public/checkin/ATL-7002/direct-contact"),
    );
    expect(call).toBeDefined();
    const sent = JSON.parse(String((call![1] as RequestInit).body));
    expect(sent.guestPhone).toBe("+919876543211");
    expect(sent.marketingWhatsAppOptIn).toBe(true);
  });

  test("does not render capture card when guest already has a deliverable phone or when dismissed", () => {
    const { rerender } = render(
      <GuestGuidebook
        appliances="Use main switch"
        bookingRef="ATL-7003"
        token="signed-tok-3"
        guestHasDeliverablePhone={true}
      />,
    );
    expect(screen.queryByTestId("guidebook-whatsapp-capture-card")).not.toBeInTheDocument();

    rerender(
      <GuestGuidebook
        appliances="Use main switch"
        bookingRef="ATL-7003"
        token="signed-tok-3"
        guestHasDeliverablePhone={false}
      />,
    );
    expect(screen.getByTestId("guidebook-whatsapp-capture-card")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/dismiss whatsapp/i));
    expect(screen.queryByTestId("guidebook-whatsapp-capture-card")).not.toBeInTheDocument();
  });

  test("NOTIF-208: hides marketing opt-in on OTA bookings, sends false, and renders DPDP §5 notice naming host", async () => {
    fetchMock().mockResolvedValueOnce(json({ phoneSaved: true, marketingWhatsAppOptIn: false }));

    render(
      <GuestGuidebook
        appliances="Use main switch"
        bookingRef="ABB-7004"
        token="signed-tok-4"
        guestHasDeliverablePhone={false}
        isOtaBooking={true}
        hostBrandName="Coorg Mist Estates"
      />,
    );

    expect(screen.getByTestId("guidebook-whatsapp-capture-card")).toBeInTheDocument();
    expect(screen.queryByTestId("guidebook-marketing-optin")).not.toBeInTheDocument();

    const dpdp = screen.getByTestId("guidebook-dpdp-notice");
    expect(dpdp.textContent).toContain("Coorg Mist Estates");
    expect(dpdp.textContent).not.toMatch(/channex|atlas homestays/i);
    expect(screen.getByTestId("guidebook-dpdp-notice-privacy-link")).toHaveAttribute("href", "/privacy");

    fireEvent.change(screen.getByTestId("guidebook-whatsapp-phone"), {
      target: { value: "9876543219" },
    });
    fireEvent.click(screen.getByTestId("guidebook-whatsapp-submit"));
    await settle();

    const call = fetchMock().mock.calls.find(([u]) =>
      String(u).includes("/api/public/checkin/ABB-7004/direct-contact"),
    );
    expect(call).toBeDefined();
    const sent = JSON.parse(String((call![1] as RequestInit).body));
    expect(sent.marketingWhatsAppOptIn).toBe(false);
  });
});
