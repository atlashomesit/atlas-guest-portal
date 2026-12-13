import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PreArrivalChecklistBar, { computePreArrivalSteps } from "./PreArrivalChecklistBar";

describe("PreArrivalChecklistBar (GUEST-139)", () => {
  it("lists ID, arrival time, rules and balance when all are open", () => {
    const steps = computePreArrivalSteps({ status: "Confirmed", hasIdDocument: false, hasArrivalTime: false, houseRulesPending: true, balanceDue: 500, checkinPath: "/check-in/X?t=1", payPath: "/pay/abc" });
    expect(steps.map((s) => s.key)).toEqual(["id", "arrival", "rules", "balance"]);
    expect(steps.find((s) => s.key === "balance")?.href).toBe("/pay/abc");
    expect(steps.find((s) => s.key === "id")?.href).toBe("/check-in/X?t=1");
  });

  it("OTA-prepaid never shows a balance step", () => {
    const steps = computePreArrivalSteps({ status: "Confirmed", hasIdDocument: false, hasArrivalTime: false, isOtaBooking: true, balanceDue: 900 });
    expect(steps.length).toBe(2);
    expect(steps.some((s) => s.key === "balance")).toBe(false);
  });

  it("shows nothing when the API sent no flags", () => {
    expect(computePreArrivalSteps({ status: "Confirmed", balanceDue: 500 })).toEqual([]);
  });

  it("no steps for cancelled or checked-in stays", () => {
    expect(computePreArrivalSteps({ status: "Cancelled" })).toEqual([]);
    expect(computePreArrivalSteps({ status: "CheckedIn" })).toEqual([]);
  });

  it("renders only the open steps with one-tap links", () => {
    render(
      <MemoryRouter>
        <PreArrivalChecklistBar status="Confirmed" hasIdDocument hasArrivalTime={false} balanceDue={0} checkinPath="/check-in/X?t=1" />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("pre-arrival-checklist-progress").textContent).toContain("1 of 2 done");
    expect(screen.queryByTestId("pre-arrival-step-id")).toBeNull();
    expect(screen.getByTestId("pre-arrival-step-arrival").getAttribute("href")).toBe("/check-in/X?t=1");
    expect(screen.queryByTestId("pre-arrival-step-balance")).toBeNull();
  });

  it("renders nothing when every step is done", () => {
    const { container } = render(
      <MemoryRouter>
        <PreArrivalChecklistBar status="Confirmed" hasIdDocument hasArrivalTime balanceDue={0} />
      </MemoryRouter>,
    );
    expect(container.firstChild).toBeNull();
  });
});
