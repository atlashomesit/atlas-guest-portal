import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TalkToUsVoiceWidget from "./TalkToUsVoiceWidget";
import CheckoutVoiceEntry from "./CheckoutVoiceEntry";
import { settle } from "@/test/settle";

vi.mock("@/runtime-config", () => ({ getApiBaseUrl: () => "https://api.test" }));
vi.mock("@/api/client", () => ({ getApiHeaders: () => ({}) }));

describe("checkout voice entry", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ enabled: true }) }));
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("draws no floating pill on checkout, and the in-page button opens the dialog", async () => {
    render(<><CheckoutVoiceEntry /><TalkToUsVoiceWidget hideLauncher /></>);
    await settle();
    expect(document.querySelector(".atlas-voice-pill")).toBeNull();
    fireEvent.click(screen.getByTestId("checkout-talk-to-us"));
    await settle();
    expect(screen.getByRole("dialog", { name: "Talk to us" })).toBeTruthy();
  });
});
