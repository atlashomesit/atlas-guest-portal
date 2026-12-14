import { settle } from '@/test/settle';
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import BnbCustomQuestionsSection from "./BnbCustomQuestionsSection";

describe("BnbCustomQuestionsSection (BNB-101)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads property questions with guest token and submits answers", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          questions: [
            { id: "q-park", label: "Need parking?", fieldType: "Boolean", options: null, required: true, showOnToday: true },
            { id: "q-tea", label: "Evening tea?", fieldType: "Select", options: ["Masala", "Green"], required: false, showOnToday: true },
          ],
          answers: {},
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ saved: true, answerCount: 2 }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<BnbCustomQuestionsSection bookingId={42} token="tok-abc" />);

    expect((await settle(), screen.getByTestId("bnb-custom-questions-section"))).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("bnb-q-q-park-yes"));
    fireEvent.change(screen.getByLabelText(/Evening tea/i), { target: { value: "Masala" } });
    fireEvent.click(screen.getByTestId("bnb-custom-questions-save"));

    await settle();
      expect(screen.getByTestId("bnb-custom-questions-saved")).toBeInTheDocument();
    ;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("/api/guest/bookings/42/custom-answers?t=tok-abc");
  });
});
