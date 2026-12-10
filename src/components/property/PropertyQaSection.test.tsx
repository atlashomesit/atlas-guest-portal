import { render, screen } from "@testing-library/react";
import { settle } from "../../test/settle";
import PropertyQaSection from "./PropertyQaSection";

describe("PropertyQaSection GUEST-146", () => {
  it("loads published Q&A", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify([{ id: "1", question: "Parking?", answer: "Yes", isPublished: true }]),
      }),
    );
    render(<PropertyQaSection listingId={42} />);
    await settle();
    expect(screen.getByText("Parking?")).toBeInTheDocument();
  });
});