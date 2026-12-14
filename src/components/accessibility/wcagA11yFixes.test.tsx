import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ErrorDisplay from "../ErrorDisplay";
import BookingCard from "../homepage_components/hotelBooking_form/BookingCard";
import InstantRescheduleCard from "../booking/InstantRescheduleCard";
import { SearchByImageModal } from "../search/SearchByImageModal";

describe("WCAG 2.1 AA targeted fixes (UX-A11Y-001, UX-A11Y-002)", () => {
  it("ErrorDisplay exposes role='alert' for screen readers", () => {
    render(
      <ErrorDisplay
        error={{ code: "ERR_PAYMENT", message: "Payment could not be completed." }}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Payment could not be completed.");
  });

  it("BookingCard associates all labels with their form controls via htmlFor/id", () => {
    render(
      <MemoryRouter>
        <BookingCard propertyId={42} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText("Check-in")).toBeInTheDocument();
    expect(screen.getByLabelText("Check-out")).toBeInTheDocument();
    expect(screen.getByLabelText("Guests")).toBeInTheDocument();
  });

  it("InstantRescheduleCard exposes aria-expanded on toggle and role='alert' on missing-date error", () => {
    render(
      <InstantRescheduleCard
        bookingId={101}
        currentCheckIn=""
        currentCheckOut=""
      />,
    );
    const toggle = screen.getByTestId("instant-reschedule-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByTestId("reschedule-check-quote-btn"));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/check-in and check-out/i);
  });

  it("SearchByImageModal labels the file input", () => {
    render(
      <SearchByImageModal
        isOpen={true}
        onClose={vi.fn()}
        onResults={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Property photo")).toBeInTheDocument();
  });
});
