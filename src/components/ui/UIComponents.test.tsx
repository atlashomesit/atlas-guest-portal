import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button } from "./Button";
import { Input } from "./Input";
import { Card } from "./Card";
import { Typography } from "./Typography";

describe("UI components", () => {
  it("renders button variants", () => {
    render(
      <div>
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
      </div>
    );

    expect(screen.getByText("Primary")).toHaveClass("rb-button");
    expect(screen.getByText("Secondary")).toHaveClass("rb-button--secondary");
  });

  it("supports textarea and select inputs", () => {
    render(
      <div>
        <Input as="textarea" name="notes" aria-label="Notes" />
        <Input as="select" name="destination" aria-label="Destination">
          <option>Option</option>
        </Input>
      </div>
    );

    expect(screen.getByLabelText("Notes").tagName.toLowerCase()).toBe("textarea");
    expect(screen.getByLabelText("Destination").tagName.toLowerCase()).toBe("select");
  });

  it("wraps content in card and typography", () => {
    render(
      <Card>
        <Typography variant="h3">Inside card</Typography>
      </Card>
    );

    expect(screen.getByText("Inside card")).toBeInTheDocument();
    expect(screen.getByText("Inside card")).toHaveClass("rb-typography--h3");
  });

  it("applies loading state semantics on Button", () => {
    render(<Button loading>Save</Button>);

    const button = screen.getByRole("button", { name: /Save/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveClass("rb-button--loading");
    expect(button.querySelector(".rb-button__spinner")).toBeInTheDocument();
  });

  it("generates unique aria-describedby IDs and applies error state on Input", () => {
    render(
      <div>
        <Input aria-label="Email" error="Invalid email" />
        <Input aria-label="Phone" error="Invalid phone" />
        <Input aria-label="Name" helper="As shown on ID" />
      </div>
    );

    const email = screen.getByLabelText("Email");
    const phone = screen.getByLabelText("Phone");
    const name = screen.getByLabelText("Name");

    const emailDescId = email.getAttribute("aria-describedby");
    const phoneDescId = phone.getAttribute("aria-describedby");
    const nameDescId = name.getAttribute("aria-describedby");

    expect(emailDescId).toBeTruthy();
    expect(phoneDescId).toBeTruthy();
    expect(nameDescId).toBeTruthy();
    expect(emailDescId).not.toBe(phoneDescId);
    expect(email).toHaveClass("rb-input--error");
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Invalid email")).toHaveAttribute("role", "alert");
    expect(screen.getByText("Invalid email").id).toBe(emailDescId);
    expect(screen.getByText("Invalid phone").id).toBe(phoneDescId);
    expect(screen.getByText("As shown on ID").id).toBe(nameDescId);
  });
});
