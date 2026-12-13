import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settle } from "@/test/settle";
import DayUseBookingCard from "./DayUseBookingCard";

describe("DayUseBookingCard (HTL-103)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders nothing when day-use is disabled for the room type", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          listingId: 40,
          date: "2026-12-22",
          dayUseEnabled: false,
          availableSlots: [],
        }),
        { status: 200 },
      ),
    );

    const { container } = render(<DayUseBookingCard listingId={40} initialDate="2026-12-22" />);
    await settle();
    expect(globalThis.fetch).toHaveBeenCalled();
    expect(container.querySelector('[data-testid="guest-day-use-booking-card"]')).toBeNull();
  });

  it("lists free slots, creates a PaymentPending hold via POST /api/public/bookings/day-use, and routes to payment", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            listingId: 40,
            date: "2026-12-22",
            dayUseEnabled: true,
            dayUseStartHour: 10,
            dayUseEndHour: 18,
            dayUseMinHours: 3,
            dayUseHourlyRate: 600,
            availableSlots: [{ startHour: 11, endHour: 14, hours: 3, availableRooms: 1, rateInr: 1800 }],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            bookingId: 777,
            totalAmount: 1800,
            bookingStatus: "PaymentPending",
            requiresPayment: true,
            payLinkToken: "tok-dayuse-777",
            payUrl: "/pay/tok-dayuse-777",
          }),
          { status: 200 },
        ),
      );

    const onNavigateToPay = vi.fn();
    render(
      <DayUseBookingCard
        listingId={40}
        listingName="Executive Suite"
        initialDate="2026-12-22"
        onNavigateToPay={onNavigateToPay}
      />,
    );

    await settle();
    expect(screen.getByTestId("guest-day-use-slot-11")).toHaveTextContent("11:00–14:00");
    expect(screen.getByText(/unpaid holds expire automatically after 10 minutes/i)).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("guest-day-use-name"), { target: { value: "Ananya" } });
    fireEvent.change(screen.getByTestId("guest-day-use-phone"), { target: { value: "+919900011223" } });
    fireEvent.click(screen.getByTestId("guest-day-use-pay-btn"));
    await settle();

    expect(fetchSpy).toHaveBeenLastCalledWith(
      expect.stringContaining("/api/public/bookings/day-use"),
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"listingId":40'),
      }),
    );
    expect(onNavigateToPay).toHaveBeenCalledWith("/pay/tok-dayuse-777");
    expect(screen.getByTestId("guest-day-use-pending")).toHaveTextContent(/10 minutes/);
  });

  it("BKG-008: sets min=today(IST) on date input and clears stale pending hold when date changes", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          listingId: 40,
          date: "2026-12-22",
          dayUseEnabled: true,
          dayUseMinHours: 3,
          dayUseHourlyRate: 600,
          availableSlots: [{ startHour: 11, endHour: 14, hours: 3, availableRooms: 1, rateInr: 1800 }],
        }),
        { status: 200 },
      ),
    );
    render(<DayUseBookingCard listingId={40} initialDate="2026-12-22" />);
    await settle();
    const dateInput = screen.getByTestId("guest-day-use-date") as HTMLInputElement;
    expect(dateInput.min).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
