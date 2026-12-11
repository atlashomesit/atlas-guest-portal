import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import StayModifyCard from "./StayModifyCard";

const options = {
  allowed: true, cutoffHours: 48, checkinDate: "2026-12-20", checkoutDate: "2026-12-22", guests: 2, maxGuests: 3,
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("StayModifyCard (BNB-103)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders nothing when the host does not allow changes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ ...options, allowed: false }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<StayModifyCard bookingId={7} token="abc" currency="INR" onChanged={() => {}} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("quotes, then confirms at the quoted difference", async () => {
    const onChanged = vi.fn();
    const quote = { newTotal: 3000, difference: 1000, balanceDueAfter: 1000 };
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(json(init?.method === "POST" ? quote : options)));
    vi.stubGlobal("fetch", fetchMock);
    render(<StayModifyCard bookingId={7} token="abc" currency="INR" onChanged={onChanged} />);

    fireEvent.click(await screen.findByTestId("modify-stay-trigger"));
    fireEvent.change(screen.getByTestId("modify-stay-checkout"), { target: { value: "2026-12-23" } });
    fireEvent.click(screen.getByTestId("modify-stay-check"));
    fireEvent.click(await screen.findByTestId("modify-stay-confirm"));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts[0][0]).toContain("/api/public/bookings/7/modify-stay/quote?t=abc");
    expect(JSON.parse(String(posts[1][1]?.body))).toMatchObject({ checkoutDate: "2026-12-23", expectedDifference: 1000 });
  });

  it("shows the server's reason when the dates are taken", async () => {
    vi.stubGlobal("fetch", vi.fn((_: string, init?: RequestInit) =>
      Promise.resolve(init?.method === "POST" ? json({ message: "Those dates are not available." }, 409) : json(options))));
    render(<StayModifyCard bookingId={7} token="abc" currency="INR" onChanged={() => {}} />);
    fireEvent.click(await screen.findByTestId("modify-stay-trigger"));
    fireEvent.change(screen.getByTestId("modify-stay-guests"), { target: { value: "3" } });
    fireEvent.click(screen.getByTestId("modify-stay-check"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Those dates are not available.");
  });
});
