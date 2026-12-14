import { settle } from '@/test/settle';
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SaveSearchModal } from "./SaveSearchModal";

describe("SaveSearchModal (UI-009)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("closes on Escape and backdrop click, and exposes radio semantics with 44px targets", () => {
    const onClose = vi.fn();
    render(
      <SaveSearchModal
        open
        onClose={onClose}
        searchCriteria={{ destination: "Goa", guests: 2 }}
      />,
    );

    const emailRadio = screen.getByRole("radio", { name: "Email" });
    const whatsappRadio = screen.getByRole("radio", { name: "WhatsApp" });
    expect(emailRadio).toHaveAttribute("aria-checked", "true");
    expect(whatsappRadio).toHaveAttribute("aria-checked", "false");

    fireEvent.click(whatsappRadio);
    expect(whatsappRadio).toHaveAttribute("aria-checked", "true");
    expect(emailRadio).toHaveAttribute("aria-checked", "false");

    expect(screen.getByRole("button", { name: /close save search modal/i }).className).toContain("h-11");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("save-search-modal"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("announces save success with role=status and resets stale saved state when reopened", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const { rerender } = render(
      <SaveSearchModal open onClose={vi.fn()} searchCriteria={{ destination: "Goa" }} />,
    );

    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: "guest@example.com" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /save search & enable alerts/i }));

    const success = (await settle(), screen.getByTestId("save-search-success"));
    expect(success).toHaveAttribute("role", "status");

    rerender(<SaveSearchModal open={false} onClose={vi.fn()} searchCriteria={{ destination: "Goa" }} />);
    rerender(<SaveSearchModal open onClose={vi.fn()} searchCriteria={{ destination: "Coorg" }} />);

    expect(screen.queryByTestId("save-search-success")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
  });
});
