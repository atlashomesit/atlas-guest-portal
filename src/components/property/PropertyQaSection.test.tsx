import { fireEvent, render, screen } from "@testing-library/react";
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

  it("sends a guest question and says the host answers first", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201, text: async () => "[]" });
    vi.stubGlobal("fetch", fetchMock);
    render(<PropertyQaSection listingId={42} />);
    await settle();
    fireEvent.change(screen.getByTestId("property-qa-ask"), {
      target: { value: "Is there parking nearby?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit question" }));
    await settle();
    expect(screen.getByRole("status")).toHaveTextContent("The host will answer");
    expect(fetchMock.mock.calls.at(-1)?.[1]).toMatchObject({ method: "POST" });
  });
});
