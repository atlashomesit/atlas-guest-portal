import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import InStayPulsePrompt from "./InStayPulsePrompt";

describe("REV-136 InStayPulsePrompt", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks only when the API says so and sends the rating", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ canSubmit: true }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<InStayPulsePrompt token="tk" />);
    fireEvent.click(await screen.findByRole("button", { name: "2 of 5" }));
    fireEvent.click(screen.getByRole("button", { name: "Send to host" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Your host can see this");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ rating: 2, comment: "" });
  });

  it("stays hidden otherwise", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ canSubmit: false }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<InStayPulsePrompt token="tk" />);
    await Promise.resolve();
    expect(screen.queryByTestId("in-stay-pulse")).toBeNull();
  });
});
