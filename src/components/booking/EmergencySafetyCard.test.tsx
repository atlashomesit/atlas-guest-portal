import { render, screen } from "@testing-library/react";
import EmergencySafetyCard from "./EmergencySafetyCard";

describe("EmergencySafetyCard GUEST-147", () => {
  it("renders tel links when visible", () => {
    render(
      <EmergencySafetyCard
        data={{
          visible: true,
          caretakerPhone: "+919876543210",
          hospitalPhone: "+911234567890",
          hospitalName: "City Hospital",
          policePhone: "100",
          fireExitInstructions: "Use rear stairs",
        }}
      />,
    );
    expect(screen.getByTestId("emergency-safety-card")).toBeInTheDocument();
    expect(screen.getByTestId("emergency-call-caretaker")).toHaveAttribute("href", "tel:+919876543210");
  });

  it("returns null when not visible", () => {
    const { container } = render(<EmergencySafetyCard data={{ visible: false }} />);
    expect(container.firstChild).toBeNull();
  });
});