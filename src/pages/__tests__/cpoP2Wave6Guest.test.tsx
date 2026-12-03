import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AboutPage from "../AboutPage";
import GalleryPage from "../GalleryPage";
import {
  DormNightlyGenderSchedule,
  isStayEligibleForDormGenderSchedule,
  type DormNightGenderSlot,
} from "../../components/hostel/DormNightlyGenderSchedule";
import BunkPreferenceSelector from "../../components/booking/BunkPreferenceSelector";

vi.mock("../../hooks/useTenantListings", () => ({
  useTenantListings: () => ({
    properties: [
      {
        id: 101,
        listingId: 101,
        property_name: "Villa Sol",
        property_location: "Goa",
        property_img: ["https://example.com/villa.jpg"],
        photos: [
          {
            id: "p1",
            url: "https://example.com/master.jpg",
            caption: "Ocean view",
            roomTag: "Master Bedroom",
            roomBedSummary: "1 King Bed",
          },
          {
            id: "p2",
            url: "https://example.com/pool.jpg",
            caption: "Private pool",
            roomTag: "Pool Deck",
          },
        ],
      },
    ],
    loading: false,
    error: null,
  }),
}));

describe("CPO P2 Wave 6 Guest Portal Wiring", () => {
  it("BNB-052: renders HostFrontPageStoryCard on AboutPage", () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>
    );
    expect(screen.getByTestId("host-front-page-story")).toBeTruthy();
  });

  it("CLU-066: renders RoomTaggedPhotoGallery on GalleryPage and filters by room", () => {
    render(
      <MemoryRouter>
        <GalleryPage />
      </MemoryRouter>
    );
    const gallery = screen.getByTestId("clu041-room-tagged-gallery");
    expect(gallery).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Master Bedroom" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Pool Deck" })).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: "Master Bedroom" }));
    expect(screen.getByText("1 King Bed")).toBeTruthy();
  });

  it("HSL-050: renders DormNightlyGenderSchedule and validates stay eligibility", () => {
    const slots: DormNightGenderSlot[] = [
      { date: "2026-12-01", genderMode: "Mixed", availableBeds: 4 },
      { date: "2026-12-02", genderMode: "FemaleOnly", availableBeds: 2 },
    ];
    render(<DormNightlyGenderSchedule slots={slots} />);
    expect(screen.getByTestId("dorm-nightly-gender-schedule")).toBeTruthy();
    expect(screen.getByText("Female-Only")).toBeTruthy();

    const femaleCheck = isStayEligibleForDormGenderSchedule(slots, "FemaleOnly", 2);
    expect(femaleCheck.eligible).toBe(true);

    const maleCheck = isStayEligibleForDormGenderSchedule(slots, "MaleOnly", 1);
    expect(maleCheck.eligible).toBe(false);
    expect(maleCheck.blockingDates).toEqual(["2026-12-02"]);
  });

  it("HSL-053: renders BunkPreferenceSelector with lower bunk fee and updates selection", () => {
    const onChange = vi.fn();
    render(
      <BunkPreferenceSelector
        value="any"
        lowerBunkFeeInr={150}
        onChange={onChange}
      />
    );
    expect(screen.getByTestId("hsl044-bunk-preference")).toBeTruthy();
    expect(screen.getByText(/\+₹150 per stay/)).toBeTruthy();

    fireEvent.click(screen.getByRole("radio", { name: /Lower bunk/i }));
    expect(onChange).toHaveBeenCalledWith("lower");
  });
});
