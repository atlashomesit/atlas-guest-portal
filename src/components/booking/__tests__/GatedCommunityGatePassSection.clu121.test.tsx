import { settle } from '@/test/settle';
/**
 * @vitest-environment jsdom
 *
 * CLU-121: Guest pre-arrival gated-community vehicle & passenger submission with DPDP consent gate.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GatedCommunityGatePassSection } from "../GatedCommunityGatePassSection";

describe("GatedCommunityGatePassSection (CLU-121)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("blocks submission without DPDP security-sharing consent, then submits normalized vehicles & passengers when ticked", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ bookingId: 8001 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <GatedCommunityGatePassSection
        bookingRef="ATL-8001"
        lastName="Kulkarni"
        token="tok-121"
      />,
    );

    fireEvent.change(screen.getByTestId("clu121-plate-input-0"), { target: { value: "mh-01-ab-1234" } });
    fireEvent.change(screen.getByTestId("clu121-model-input-0"), { target: { value: "Toyota Innova" } });
    fireEvent.change(screen.getByTestId("clu121-passengers-input"), { target: { value: "Meera Kulkarni, Kabir Kulkarni" } });

    // Without consent: shows error and does NOT call API
    fireEvent.click(screen.getByTestId("clu121-save-gate-pass-btn"));
    expect(screen.getByTestId("clu121-gate-pass-status")).toHaveTextContent(/consent/i);
    expect(fetchMock).not.toHaveBeenCalled();

    // Tick DPDP consent & submit
    fireEvent.click(screen.getByTestId("clu121-dpdp-consent-checkbox"));
    fireEvent.click(screen.getByTestId("clu121-save-gate-pass-btn"));

    await settle(); expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/api/public/checkin/ATL-8001/gate-pass?t=tok-121");
    const parsed = JSON.parse(init.body);
    expect(parsed.consentAccepted).toBe(true);
    expect(parsed.vehicles).toEqual([{ plateNumber: "MH-01-AB-1234", model: "Toyota Innova" }]);
    expect(parsed.passengerNames).toEqual(["Meera Kulkarni", "Kabir Kulkarni"]);
    expect(screen.getByTestId("clu121-gate-pass-status")).toHaveTextContent(/saved/i);
  });
});
