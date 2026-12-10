import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExpressMobileCheckoutCard from "./ExpressMobileCheckoutCard";

describe("ExpressMobileCheckoutCard (HTL-100)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows front-desk message when express checkout is disabled", () => {
    render(
      <ExpressMobileCheckoutCard
        bookingId={401}
        bookingToken="tok-disabled"
        enabled={false}
        items={[{ id: "room", label: "Room stay", amountInr: 4000, category: "room" }]}
        paidInr={4000}
      />,
    );
    expect(screen.getByTestId("htl064-express-checkout-disabled")).toHaveTextContent(
      /Please check out at the front desk/i,
    );
  });

  it("renders once-counted room + food bill, fires pay callback when balance due, and submits departure time when paid", async () => {
    const onPayBalance = vi.fn();
    const { rerender } = render(
      <ExpressMobileCheckoutCard
        bookingId={401}
        bookingToken="tok-401"
        enabled
        items={[
          { id: "room", label: "Room stay", amountInr: 4000, category: "room" },
          { id: "pos-501", label: "POS order POS-1001", amountInr: 640, category: "pos" },
        ]}
        paidInr={4000}
        onPayBalance={onPayBalance}
      />,
    );

    expect(screen.getByText(/Left to pay ₹640/)).toBeInTheDocument();
    expect(screen.getByTestId("express-checkout-submit-btn")).toBeDisabled();

    fireEvent.click(screen.getByTestId("express-checkout-pay-btn"));
    expect(onPayBalance).toHaveBeenCalledWith(640);

    // After balance is settled, Check out button unlocks and posts departureTime to guest-checkout
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const onCheckedOut = vi.fn();

    rerender(
      <ExpressMobileCheckoutCard
        bookingId={401}
        bookingToken="tok-401"
        enabled
        items={[
          { id: "room", label: "Room stay", amountInr: 4000, category: "room" },
          { id: "pos-501", label: "POS order POS-1001", amountInr: 640, category: "pos" },
        ]}
        paidInr={4640}
        onCheckedOut={onCheckedOut}
      />,
    );

    fireEvent.change(screen.getByTestId("express-checkout-departure-time"), { target: { value: "10:45" } });
    fireEvent.click(screen.getByTestId("express-checkout-submit-btn"));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/public/bookings/401/guest-checkout?t=tok-401"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ departureTime: "10:45" }),
        }),
      );
    });
    expect(onCheckedOut).toHaveBeenCalled();
    expect(await screen.findByText(/Checked out online/i)).toBeInTheDocument();
  });
});
