import { fireEvent, render, screen } from "@testing-library/react";
import { settle } from '@/test/settle';
import { afterEach, describe, expect, it, vi } from "vitest";
import LateArrivalPanel, { isAfterClose } from "./LateArrivalPanel";

const info = { receptionCloseTime: "22:00", quietHoursStart: "23:00", quietHoursEnd: "07:00", closedNow: false, acknowledged: false };

describe("LateArrivalPanel (HSL-106)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("matches the curfew rule", () => {
    expect(isAfterClose("23:00", "22:00")).toBe(true);
    expect(isAfterClose("01:00", "22:00")).toBe(true);
    expect(isAfterClose("21:00", "22:00")).toBe(false);
  });

  it("stays hidden for an on-time arrival", () => {
    render(<LateArrivalPanel info={info} arrivalTime="18:00" bookingRef="R1" lastName="Rao" token="" />);
    expect(screen.queryByTestId("late-arrival-panel")).toBeNull();
  });

  it("shows instructions only after the quiet-hours agreement is saved", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...info, acknowledged: true, lateEntryInstructions: "Ring the side bell" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<LateArrivalPanel info={info} arrivalTime="23:30" bookingRef="R1" lastName="Rao" token="t" />);

    const button = screen.getByRole("button", { name: /show entry instructions/i });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/I agree to quiet hours/));
    fireEvent.click(button);

    await settle();
    expect(screen.getByText("Ring the side bell")).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ estimatedArrivalTime: "23:30", agreeToQuietHours: true });
  });
});
