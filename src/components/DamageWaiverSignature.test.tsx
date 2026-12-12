import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import DamageWaiverSignature from "./DamageWaiverSignature";

afterEach(() => {
  cleanup();
});

describe("DamageWaiverSignature", () => {
  test("typed mode submits typedName", () => {
    const onSign = vi.fn();
    render(<DamageWaiverSignature busy={false} onCancel={() => undefined} onSign={onSign} />);

    fireEvent.change(screen.getByTestId("waiver-typed-name"), { target: { value: "Priya Sharma" } });
    fireEvent.click(screen.getByTestId("waiver-sign-submit"));

    expect(onSign).toHaveBeenCalledWith({ signatureType: "typed", typedName: "Priya Sharma" });
  });

  test("submit disabled until typed name present", () => {
    render(<DamageWaiverSignature busy={false} onCancel={() => undefined} onSign={() => undefined} />);
    expect(screen.getByTestId("waiver-sign-submit")).toBeDisabled();
  });

  test("closes on Escape and exposes aria-pressed and canvas aria-label (UI-010)", () => {
    const onCancel = vi.fn();
    render(<DamageWaiverSignature busy={false} onCancel={onCancel} onSign={() => undefined} />);

    const typedBtn = screen.getByTestId("waiver-mode-typed");
    const drawnBtn = screen.getByTestId("waiver-mode-drawn");
    expect(typedBtn).toHaveAttribute("aria-pressed", "true");
    expect(drawnBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(drawnBtn);
    expect(drawnBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("waiver-draw-canvas")).toHaveAttribute("aria-label", "Signature drawing area");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
