import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PreArrivalRoomPreferencesCard from "./PreArrivalRoomPreferencesCard";
import { settle } from "@/test/settle";

describe("PreArrivalRoomPreferencesCard (BNB-036)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders bed setup, extra pillows, baby crib, and ground-floor controls", () => {
    const html = renderToStaticMarkup(<PreArrivalRoomPreferencesCard />);
    expect(html).toContain("Preferred bed setup");
    expect(html).toContain("Extra pillows");
    expect(html).toContain("Baby crib / cot");
    expect(html).toContain("Ground-floor / step-free access");
  });

  it("ENG-090: POSTs normalized room preferences to GuestBnbPreferencesController when bookingId and token are provided", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ bookingId: 405 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const onSaved = vi.fn();

    render(<PreArrivalRoomPreferencesCard bookingId={405} bookingToken="tok-abc" onSaved={onSaved} />);
    fireEvent.change(screen.getByLabelText(/Preferred bed setup/i), { target: { value: "king" } });
    fireEvent.click(screen.getByLabelText(/Extra pillows/i));
    fireEvent.click(screen.getByLabelText(/Ground-floor/i));
    fireEvent.change(screen.getByLabelText(/Additional room notes/i), { target: { value: "Quiet room please" } });
    fireEvent.click(screen.getByTestId("bnb036-save-room-preferences"));
    await settle();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain("/api/guest/bookings/405/room-preferences?t=tok-abc");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      bedSetup: "King",
      extraPillows: true,
      babyCrib: false,
      quietOrGroundFloor: true,
      customNote: "Quiet room please",
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
