import { render, screen, waitFor } from "@testing-library/react";
import PropertyQaSection from "./PropertyQaSection";

describe("PropertyQaSection GUEST-146", () => {
  it("loads published Q&A", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [{ id: "1", question: "Parking?", answer: "Yes", isPublished: true }],
      }),
    );
    render(<PropertyQaSection listingId={42} />);
    await waitFor(() => expect(screen.getByText("Parking?")).toBeInTheDocument());
  });
});