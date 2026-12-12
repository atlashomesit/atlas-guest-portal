import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { settle } from "@/test/settle";
import ReviewSubmitPage from "./ReviewSubmitPage";

vi.mock("../components/SEO", () => ({ default: () => null }));

describe("ReviewSubmitPage — double-submit & error alert (FN-014)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("prevents duplicate POST /api/reviews while submission is in flight and exposes role=alert on validation errors", async () => {
    let postCount = 0;
    let resolvePost!: (res: Response) => void;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/invite-click/")) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/api/reviews/check/")) {
        return new Response(
          JSON.stringify({
            bookingId: 10,
            guestName: "Asha Rao",
            propertyName: "Villa Sol",
            listingName: "Pool Room",
            listingId: 5,
            checkedOut: true,
            alreadyReviewed: false,
            checkoutDate: "2026-12-01",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/review-funnel/")) {
        return new Response(JSON.stringify({ hasGoogleReviewLink: false }), { status: 200 });
      }
      if (init?.method === "POST" && url.endsWith("/api/reviews")) {
        postCount += 1;
        return new Promise<Response>((resolve) => {
          resolvePost = resolve;
        });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/review/10?t=tok-10"]}>
        <Routes>
          <Route path="/review/:bookingId" element={<ReviewSubmitPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    // Validation error must be announced with role="alert"
    fireEvent.submit(screen.getByRole("button", { name: /Submit Review/i }).closest("form")!);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(/select a star rating/i);

    // Fill all required ratings + body
    fireEvent.click(screen.getByRole("button", { name: "Overall rating: 5 of 5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Cleanliness: 5 of 5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Value: 5 of 5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Check-in: 5 of 5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Host communication: 5 of 5 stars" }));
    fireEvent.change(screen.getByLabelText(/Your experience/i), {
      target: { value: "Wonderful stay with spotless rooms and warm hospitality." },
    });

    const form = screen.getByRole("button", { name: /Submit Review/i }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(postCount).toBe(1);
    resolvePost(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await settle();
  });
});
