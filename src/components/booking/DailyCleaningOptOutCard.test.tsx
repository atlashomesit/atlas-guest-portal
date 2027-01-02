import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import DailyCleaningOptOutCard from "./DailyCleaningOptOutCard";
import { settle } from "@/test/settle";

describe("DailyCleaningOptOutCard (BNB-035)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders daily, fresh towels only, and skip cleaning options", () => {
    const html = renderToStaticMarkup(<DailyCleaningOptOutCard bookingToken="tok-123" />);
    expect(html).toContain("Standard daily cleaning");
    expect(html).toContain("Fresh towels only");
    expect(html).toContain("Skip cleaning");
  });

  it("ENG-090: POSTs to GuestBnbPreferencesController when bookingId is provided", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ bookingId: 405, housekeepingPreferences: { defaultPreference: "SkipCleaning" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const onSaved = vi.fn();

    render(<DailyCleaningOptOutCard bookingId={405} bookingToken="tok-abc" onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("radio", { name: /Skip cleaning/i }));
    await settle();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain("/api/guest/bookings/405/housekeeping-preference?t=tok-abc");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ defaultPreference: "SkipCleaning" });
    expect(onSaved).toHaveBeenCalledWith("skip_cleaning");
  });
});
