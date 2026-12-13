import { settle } from '@/test/settle';
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MidStayPulseCard } from "../components/booking/MidStayPulseCard";

describe("GUEST-142 MidStayPulseCard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders 1-tap pulse for in-house bookings and submits Great", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ bookingId: 55, isInHouse: true, submitted: false }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ bookingId: 55, reused: false, status: "Great" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<MidStayPulseCard bookingId={55} token="tok123" />);

    const greatBtn = (await settle(), screen.getByTestId("mid-stay-pulse-great"));
    fireEvent.click(greatBtn);

    await settle();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    ;
    expect((await settle(), screen.getByTestId("mid-stay-pulse-confirmed"))).toBeTruthy();
  });

  it("submits NeedsAttention with note and confirms alert", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ bookingId: 55, isInHouse: true, submitted: false }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ bookingId: 55, reused: false, status: "NeedsAttention", opsTaskId: 77 }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<MidStayPulseCard bookingId={55} token="tok123" />);

    fireEvent.click((await settle(), screen.getByTestId("mid-stay-pulse-needs-attention")));
    fireEvent.change(screen.getByTestId("mid-stay-pulse-note"), { target: { value: "Extra towels please" } });
    fireEvent.click(screen.getByTestId("mid-stay-pulse-submit"));

    await settle();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    ;
    const confirmed = (await settle(), screen.getByTestId("mid-stay-pulse-confirmed"));
    expect(confirmed.textContent).toContain("team has been alerted");
  });
});
