import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CustomReviewQuestions from "../components/CustomReviewQuestions";

describe("REV-135 custom review questions", () => {
  it("records a rating against its question and renders nothing without questions", () => {
    const onChange = vi.fn();
    const { rerender, container } = render(
      <CustomReviewQuestions questions={[{ id: "a", type: "rating", text: "Breakfast?" }]} answers={{}} onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Breakfast?: 2 of 5" }));
    expect(onChange).toHaveBeenCalledWith({ a: { questionId: "a", rating: 2 } });
    rerender(<CustomReviewQuestions questions={[]} answers={{}} onChange={onChange} />);
    expect(container).toBeEmptyDOMElement();
  });
});
