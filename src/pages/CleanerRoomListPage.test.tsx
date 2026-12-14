import { settle } from '@/test/settle';
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CleanerRoomListPage from "./CleanerRoomListPage";

describe("CleanerRoomListPage (BNB-102)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders assigned rooms with zero PII/money and updates status on 1-tap Mark Clean", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          date: "2026-12-11",
          rooms: [{ listingId: 10, roomName: "Garden Room", status: "Dirty" }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ listingId: 10, status: "Clean" }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/cleaner/cln-12345"]}>
        <Routes>
          <Route path="/cleaner/:token" element={<CleanerRoomListPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await settle(), screen.getByText("Garden Room"))).toBeInTheDocument();
    expect(screen.getByTestId("cleaner-room-status-10")).toHaveTextContent("Dirty");

    fireEvent.click(screen.getByTestId("cleaner-mark-clean-10"));
    await settle();
      expect(screen.getByTestId("cleaner-room-status-10")).toHaveTextContent("Clean");
    ;
    expect(String(fetchMock.mock.calls[1][0])).toContain("/api/public/cleaner/cln-12345/rooms/10/clean");
  });

  it("shows expired link message when token returns 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: false, status: 404 }));

    render(
      <MemoryRouter initialEntries={["/cleaner/cln-expired"]}>
        <Routes>
          <Route path="/cleaner/:token" element={<CleanerRoomListPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await settle(), screen.getByTestId("cleaner-error"))).toHaveTextContent(/expired/i);
  });

  it("keeps the room list visible and allows retry when Mark Clean fails", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          date: "2026-12-11",
          rooms: [{ listingId: 10, roomName: "Garden Room", status: "Dirty" }],
        }),
      })
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ listingId: 10, status: "Clean" }) });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/cleaner/cln-12345"]}>
        <Routes>
          <Route path="/cleaner/:token" element={<CleanerRoomListPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await settle(), screen.getByText("Garden Room"))).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("cleaner-mark-clean-10"));

    expect((await settle(), screen.getByTestId("cleaner-error"))).toHaveTextContent(/could not update/i);
    // Room list must remain visible so the cleaner can retry without reloading
    expect(screen.getByText("Garden Room")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("cleaner-mark-clean-10"));
    await settle();
      expect(screen.getByTestId("cleaner-room-status-10")).toHaveTextContent("Clean");
    ;
  });
});
