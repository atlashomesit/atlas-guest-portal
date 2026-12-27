import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { settle } from "@/test/settle";
import { LostItemReportCard, isWithinLostItemWindow } from "./LostItemReportCard";
import { api } from "../../api/client";

vi.mock("../../api/client", () => ({
  api: {
    post: vi.fn(),
  },
}));

describe("LostItemReportCard (GUEST-093)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("hides card for future bookings not checked out", () => {
    const now = new Date("2026-11-27T10:00:00Z");
    const { container } = render(
      <LostItemReportCard
        bookingId={101}
        status="Confirmed"
        checkoutDateIso="2026-12-05"
        now={now}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("hides card when more than 30 days past checkout", () => {
    expect(
      isWithinLostItemWindow({
        status: "CheckedOut",
        checkoutDateIso: "2026-10-01",
        now: new Date("2026-11-27T10:00:00Z"),
      }),
    ).toBe(false);
  });

  it("renders form without unbacked photo upload and submits exact JSON contract", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      data: {
        id: 77,
        itemDescription: "Blue passport holder",
        whereLeft: "Bedside drawer",
        status: "Reported",
      },
    });

    const now = new Date("2026-11-27T10:00:00Z");
    render(
      <LostItemReportCard
        bookingId={101}
        token="tok-123"
        status="CheckedOut"
        checkoutDateIso="2026-11-25"
        now={now}
      />,
    );

    fireEvent.click(screen.getByTestId("lost-item-open-btn"));
    expect(screen.getByTestId("lost-item-form")).toBeInTheDocument();
    expect(screen.queryByTestId("lost-item-photo")).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId("lost-item-desc"), {
      target: { value: "Blue passport holder" },
    });
    fireEvent.change(screen.getByTestId("lost-item-where"), {
      target: { value: "Bedside drawer" },
    });
    fireEvent.change(screen.getByTestId("lost-item-address"), {
      target: { value: "12 MG Road, Bengaluru 560001" },
    });
    fireEvent.change(screen.getByTestId("lost-item-phone"), {
      target: { value: "+91 98765 43210" },
    });
    fireEvent.click(screen.getByTestId("lost-item-submit-btn"));

    await settle();
    expect(screen.getByTestId("lost-item-success")).toBeInTheDocument();

    expect(api.post).toHaveBeenCalledWith(
      "/public/bookings/101/lost-items",
      {
        itemDescription: "Blue passport holder",
        whereLeft: "Bedside drawer",
        returnAddress: "12 MG Road, Bengaluru 560001",
        contactPhone: "+91 98765 43210",
      },
      { params: { t: "tok-123" } },
    );
    const sentBody = vi.mocked(api.post).mock.calls[0][1];
    expect(sentBody).not.toBeInstanceOf(FormData);
    expect(screen.getByTestId("lost-item-row-77")).toHaveTextContent("Blue passport holder");
    expect(screen.getByTestId("lost-item-row-77")).toHaveTextContent("Reported");
  });

  it("shows honest error feedback when lost item submission fails", async () => {
    vi.mocked(api.post).mockRejectedValueOnce({
      response: {
        status: 400,
        data: { error: "Lost item reports can only be submitted within 30 days after checkout." },
      },
    });

    const now = new Date("2026-11-27T10:00:00Z");
    render(
      <LostItemReportCard
        bookingId={101}
        token="tok-123"
        status="CheckedOut"
        checkoutDateIso="2026-11-25"
        now={now}
      />,
    );

    fireEvent.click(screen.getByTestId("lost-item-open-btn"));
    fireEvent.change(screen.getByTestId("lost-item-desc"), {
      target: { value: "Phone charger" },
    });
    fireEvent.click(screen.getByTestId("lost-item-submit-btn"));

    await settle();
    expect(screen.queryByTestId("lost-item-success")).not.toBeInTheDocument();
    expect(screen.getByTestId("lost-item-error")).toHaveTextContent(
      "Lost item reports can only be submitted within 30 days after checkout.",
    );
  });
});
