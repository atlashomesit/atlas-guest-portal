import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QrMenuLanguageSwitcher } from "./QrMenuLanguageSwitcher";

describe("QrMenuLanguageSwitcher (UI-007)", () => {
  it("renders accessible 44px touch-target buttons and calls onChange with selected locale", () => {
    const onChange = vi.fn();
    render(<QrMenuLanguageSwitcher value="en" onChange={onChange} />);

    const english = screen.getByRole("button", { name: "English" });
    const hindi = screen.getByRole("button", { name: "हिन्दी" });

    expect(english).toHaveAttribute("aria-pressed", "true");
    expect(hindi).toHaveAttribute("aria-pressed", "false");
    expect(hindi).toHaveStyle({ minHeight: "44px" });

    fireEvent.click(hindi);
    expect(onChange).toHaveBeenCalledWith("hi");
  });
});
