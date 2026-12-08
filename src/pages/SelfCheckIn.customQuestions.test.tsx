import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi, type Mock } from "vitest";
import SelfCheckIn from "./SelfCheckIn";
import { settle } from "../test/settle";

vi.mock("../components/SEO", () => ({ default: () => null }));

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("GUEST-137 — CustomCheckInQuestions mounted in SelfCheckIn", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("renders host custom check-in questions in house-rules step, validates required answers, and submits to public endpoint", async () => {
    const fetchSpy = global.fetch as Mock;
    fetchSpy.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return json([]);
      if (url.includes("/checkin-questions")) {
        return json({ bookingId: 88, answers: [{ questionId: "q1", value: "Birthday" }] });
      }
      if (url.includes("/damage-waiver")) {
        return json({ required: false, signed: true });
      }
      if (url.includes("/complete")) {
        return json({ ok: true, checkInSubmittedAtUtc: "2026-12-09T00:00:00Z" });
      }
      return json({
        bookingId: 88,
        bookingRef: "ATL-88",
        listingName: "Garden Suite",
        propertyAddress: "Goa",
        checkinDate: "2026-12-20",
        checkoutDate: "2026-12-22",
        checkinTime: "14:00",
        checkoutTime: "11:00",
        checkinInstructions: "",
        wifiName: "",
        wifiPassword: "",
        houseRulesText: "No loud music after 10pm.",
        emergencyContactPhone: "",
        doorCode: "",
        idUploadRequired: false,
        houseRulesSignedAt: "2026-12-01T10:00:00Z",
        guestCount: 1,
        guestName: "Asha Rao",
        customCheckInQuestions: [
          { id: "q1", label: "Special occasion?", type: "select", required: true, options: ["Birthday", "Anniversary"] },
          { id: "q2", label: "Arrival flight or train", type: "text", required: false },
        ],
      });
    });

    render(
      <MemoryRouter initialEntries={["/check-in/ATL-88?t=tok88"]}>
        <Routes>
          <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();

    // Advance summary -> id-upload -> house-rules
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /Skip/i }));
    await settle();

    const questionsSection = screen.getByTestId("custom-checkin-questions");
    expect(questionsSection).toBeInTheDocument();
    expect(screen.getByLabelText(/Special occasion/i)).toBeInTheDocument();

    // Required validation blocks Continue when blank
    fireEvent.click(screen.getByTestId("checkin-house-rules-continue"));
    await settle();
    expect(screen.getByText(/Please answer "Special occasion\?"/i)).toBeInTheDocument();

    // Fill required answer and proceed
    fireEvent.change(screen.getByLabelText(/Special occasion/i), { target: { value: "Birthday" } });
    fireEvent.change(screen.getByLabelText(/Arrival flight or train/i), { target: { value: "6E 412" } });
    fireEvent.click(screen.getByTestId("checkin-house-rules-continue"));
    await settle();

    const postCall = fetchSpy.mock.calls.find(([u]) => String(u).includes("/api/public/bookings/88/checkin-questions"));
    expect(postCall).toBeTruthy();
    expect(String(postCall![0])).toContain("token=tok88");
    expect(JSON.parse(String(postCall![1]?.body))).toEqual({
      answers: [
        { questionId: "q1", value: "Birthday" },
        { questionId: "q2", value: "6E 412" },
      ],
    });
  });
});
