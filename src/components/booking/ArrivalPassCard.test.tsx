import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settle } from "@/test/settle";
import ArrivalPassCard from "./ArrivalPassCard";

const reply = (body: unknown) => vi.fn().mockResolvedValue({ ok: true, json: async () => body });

describe("ArrivalPassCard (GUEST-140)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.localStorage.clear();
  });

  it("renders the QR pass when the server issues one", async () => {
    vi.stubGlobal("fetch", reply({ available: true, passToken: "abc.def", expiresAtUtc: "2999-01-01T00:00:00Z" }));
    render(<ArrivalPassCard bookingId={7} linkToken="nonce" />);
    await settle();
    expect(screen.getByTestId("arrival-pass-card")).toBeTruthy();
    expect(screen.getByLabelText("Express check-in pass QR code")).toBeTruthy();
  });

  it("renders nothing before online check-in and ID upload", async () => {
    const fetchMock = reply({ available: false });
    vi.stubGlobal("fetch", fetchMock);
    render(<ArrivalPassCard bookingId={7} linkToken="nonce" />);
    await settle();
    expect(fetchMock).toHaveBeenCalled();
    expect(screen.queryByTestId("arrival-pass-card")).toBeNull();
  });

  it("shows the saved pass when offline", async () => {
    window.localStorage.setItem("atlas.arrivalPass.7", JSON.stringify({ passToken: "abc.def", expiresAtUtc: "2999-01-01T00:00:00Z" }));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<ArrivalPassCard bookingId={7} linkToken="nonce" />);
    await settle();
    expect(screen.getByTestId("arrival-pass-card")).toBeTruthy();
  });

  it("BKG-010: clears cached pass and renders nothing when server returns 403/404", async () => {
    window.localStorage.setItem("atlas.arrivalPass.7", JSON.stringify({ passToken: "revoked.tok", expiresAtUtc: "2999-01-01T00:00:00Z" }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403 }));
    render(<ArrivalPassCard bookingId={7} linkToken="nonce" />);
    await settle();
    expect(screen.queryByTestId("arrival-pass-card")).toBeNull();
    expect(window.localStorage.getItem("atlas.arrivalPass.7")).toBeNull();
  });
});
