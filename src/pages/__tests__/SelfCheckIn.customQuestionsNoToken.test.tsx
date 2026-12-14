import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi, type Mock } from "vitest";
import SelfCheckIn from "../SelfCheckIn";
import { settle } from "../../test/settle";

vi.mock("../../components/SEO", () => ({ default: () => null }));

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("GUEST-155 — Non-token /check-in loads and submits custom check-in questions via bookingRef + lastName", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  test("fetches /api/public/bookings/{id}/checkin-questions with bookingRef + lastName when no token is present, submits answers, and advances cleanly", async () => {
    const fetchSpy = global.fetch as Mock;
    fetchSpy.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/upgrade-offers")) return json([]);
      if (url.includes("/api/public/bookings/91/checkin-questions") && method === "GET") {
        return json({
          bookingId: 91,
          propertyId: 7,
          questions: [
            { id: "q_eta", label: "Expected arrival time", type: "text", required: true },
            { id: "q_car", label: "Car registration number", type: "text", required: false },
          ],
          answers: [],
        });
      }
      if (url.includes("/api/public/bookings/91/checkin-questions") && method === "POST") {
        return json({
          bookingId: 91,
          saved: true,
          answers: [{ questionId: "q_eta", value: "16:00" }],
        });
      }
      if (url.includes("/damage-waiver")) {
        return json({ required: false, signed: true });
      }
      if (url.includes("/complete")) {
        return json({ ok: true, checkInSubmittedAtUtc: "2026-12-12T08:00:00Z" });
      }
      if (url.includes("/api/public/checkin/ATL-91")) {
        // Deliberately omit customCheckInQuestions so SelfCheckIn falls back to GET /api/public/bookings/91/checkin-questions
        return json({
          bookingId: 91,
          bookingRef: "ATL-91",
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
          guestName: "Aarav Sharma",
        });
      }
      return json({}, 404);
    });

    render(
      <MemoryRouter initialEntries={["/check-in"]}>
        <Routes>
          <Route path="/check-in" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();

    // Non-token verify using Booking Ref + Last Name
    fireEvent.change(screen.getByLabelText(/Booking reference/i), { target: { value: "ATL-91" } });
    fireEvent.change(screen.getByLabelText(/Last name/i), { target: { value: "Sharma" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    await settle();
    await settle();

    const getQuestionsCall = fetchSpy.mock.calls.find(
      ([u, init]) =>
        String(u).includes("/api/public/bookings/91/checkin-questions") &&
        (!init?.method || String(init.method).toUpperCase() === "GET"),
    );
    expect(getQuestionsCall).toBeTruthy();
    expect(String(getQuestionsCall![0])).toContain("bookingRef=ATL-91");
    expect(String(getQuestionsCall![0])).toContain("lastName=Sharma");

    // Advance summary -> id-upload -> house-rules
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /Skip/i }));
    await settle();

    // Custom question loaded from fallback GET should be rendered
    expect(screen.getByLabelText(/Expected arrival time/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Expected arrival time/i), { target: { value: "16:00" } });
    fireEvent.click(screen.getByTestId("checkin-house-rules-continue"));
    await settle();
    await settle();

    const postQuestionsCall = fetchSpy.mock.calls.find(
      ([u, init]) =>
        String(u).includes("/api/public/bookings/91/checkin-questions") &&
        String(init?.method || "").toUpperCase() === "POST",
    );
    expect(postQuestionsCall).toBeTruthy();
    expect(String(postQuestionsCall![0])).toContain("bookingRef=ATL-91");
    expect(String(postQuestionsCall![0])).toContain("lastName=Sharma");
    expect(JSON.parse(String(postQuestionsCall![1]?.body))).toEqual({
      answers: [{ questionId: "q_eta", value: "16:00" }],
    });

    // Proceeded past house rules without 401 error
    expect(screen.queryByText(/Could not save your check-in answers/i)).toBeNull();
  });
});
