import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { settle } from "@/test/settle";
import {
  StayPreferenceChips,
  SelfCheckInStayPreferences,
  STAY_PREFERENCE_OPTIONS,
} from "./StayPreferenceChips";
import { api } from "../../api/client";

vi.mock("../../api/client", () => ({
  api: {
    patch: vi.fn(),
  },
}));

describe("StayPreferenceChips (GUEST-090)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders all 6 preference chips with >=44px touch target", () => {
    const onChange = vi.fn();
    render(<StayPreferenceChips selected={[]} onChange={onChange} />);

    for (const opt of STAY_PREFERENCE_OPTIONS) {
      const chip = screen.getByTestId(`stay-pref-chip-${opt.slug}`);
      expect(chip).toBeInTheDocument();
      expect(chip).toHaveAttribute("aria-checked", "false");
      expect(chip.style.minHeight).toBe("44px");
    }
  });

  it("toggles chips on and off", () => {
    const onChange = vi.fn();
    const { rerender } = render(<StayPreferenceChips selected={[]} onChange={onChange} />);

    fireEvent.click(screen.getByTestId("stay-pref-chip-infant_crib"));
    expect(onChange).toHaveBeenCalledWith(["infant_crib"]);

    rerender(<StayPreferenceChips selected={["infant_crib"]} onChange={onChange} />);
    expect(screen.getByTestId("stay-pref-chip-infant_crib")).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByTestId("stay-pref-chip-infant_crib"));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("uses exact server-accepted preference slugs including ground_floor", () => {
    expect(STAY_PREFERENCE_OPTIONS.map((o) => o.slug)).toEqual([
      "infant_crib",
      "ground_floor",
      "quiet_room",
      "extra_pillows",
      "early_arrival",
      "celebration_setup",
    ]);
  });

  it("saves stay preferences in SelfCheckInStayPreferences via PATCH /guest/bookings/{id}/stay-preferences with tags payload", async () => {
    vi.mocked(api.patch).mockResolvedValueOnce({
      data: { bookingId: 42, stayPreferenceTags: ["quiet_room", "extra_pillows", "ground_floor"] },
    });

    render(
      <SelfCheckInStayPreferences
        bookingId={42}
        token="tok-abc"
        initialTags={["quiet_room", "ground_floor_access"]}
      />,
    );

    expect(screen.queryByTestId("checkin-stay-pref-note")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("checkin-stay-pref-chip-extra_pillows"));
    fireEvent.click(screen.getByTestId("checkin-stay-pref-save"));

    await settle();
    expect(screen.getByTestId("checkin-stay-pref-saved")).toBeInTheDocument();

    expect(api.patch).toHaveBeenCalledWith(
      "/guest/bookings/42/stay-preferences",
      {
        tags: ["quiet_room", "ground_floor", "extra_pillows"],
      },
      { params: { t: "tok-abc" } },
    );
  });

  it("shows honest error feedback when saving stay preferences fails", async () => {
    vi.mocked(api.patch).mockRejectedValueOnce({
      response: { status: 400, data: { error: "Invalid stay preference." } },
    });

    render(
      <SelfCheckInStayPreferences
        bookingId={42}
        token="tok-abc"
        initialTags={["quiet_room"]}
      />,
    );

    fireEvent.click(screen.getByTestId("checkin-stay-pref-save"));

    await settle();
    expect(screen.queryByTestId("checkin-stay-pref-saved")).not.toBeInTheDocument();
    expect(screen.getByTestId("checkin-stay-pref-error")).toHaveTextContent("Invalid stay preference.");
  });
});
