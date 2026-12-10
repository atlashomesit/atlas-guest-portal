import { fireEvent, render, screen } from "@testing-library/react";
import PublicReviewsSection from "./PublicReviewsSection";

describe("PublicReviewsSection MKT-117", () => {
  it("toggles topic chips and emits keyword changes", () => {
    const onKeyword = vi.fn();
    const onTopic = vi.fn();
    render(<PublicReviewsSection keyword="" topic={null} onKeywordChange={onKeyword} onTopicChange={onTopic} />);
    fireEvent.change(screen.getByTestId("review-keyword-input"), { target: { value: "wifi" } });
    expect(onKeyword).toHaveBeenCalledWith("wifi");
    fireEvent.click(screen.getByTestId("review-topic-wifi"));
    expect(onTopic).toHaveBeenCalledWith("wifi");
  });
});