import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { settle } from "@/test/settle";
import MarketplaceInquiryThreadPage from "../MarketplaceInquiryThreadPage";

describe("MarketplaceInquiryThreadPage — edge cases (FN-011)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows not-found without calling fetch when token is missing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/marketplace/inquiries"]}>
        <Routes>
          <Route path="/marketplace/inquiries" element={<MarketplaceInquiryThreadPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("mkt-inquiry-not-found")).toBeInTheDocument();
  });

  it("prevents duplicate reply POST while a reply is already in flight", async () => {
    let resolvePost!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ messages: [{ id: "1", sender: "host", body: "Hello!", createdAt: "2026-12-01" }] }),
      })
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolvePost = resolve;
          }),
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ messages: [{ id: "1", sender: "host", body: "Hello!", createdAt: "2026-12-01" }] }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/marketplace/inquiries/tok-1"]}>
        <Routes>
          <Route path="/marketplace/inquiries/:token" element={<MarketplaceInquiryThreadPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const textarea = screen.getByTestId("mkt-inquiry-reply");
    fireEvent.change(textarea, { target: { value: "Is parking available?" } });
    const form = textarea.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    resolvePost({ ok: true, status: 200, json: async () => ({}) } as Response);
    await settle();
  });
});
