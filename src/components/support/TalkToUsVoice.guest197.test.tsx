import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TalkToUsVoiceWidget from "./TalkToUsVoiceWidget";
import SupportWidget from "./SupportWidget";
import { settle } from "@/test/settle";
import { OPEN_VOICE_EVENT, VOICE_ENABLED_BODY_ATTR } from "@/components/property/propertyHelpEvents";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/runtime-config", () => ({ getApiBaseUrl: () => "https://api.test" }));
vi.mock("@/api/client", () => ({ getApiHeaders: () => ({ "X-Tenant-Slug": "t1" }) }));

describe("GUEST-197 one launcher on phones", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ enabled: true }) }));
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("the floating voice pill is hidden at 767px and below (393x844 included), shown above", () => {
    const voiceCss = readFileSync(resolve(__dirname, "TalkToUsVoiceWidget.css"), "utf8");
    expect(voiceCss).toMatch(/@media \(max-width: 767px\)\s*\{\s*\.atlas-voice-pill\s*\{\s*display: none;/);
  });

  it("the pill carries the hide class and the widget advertises itself", async () => {
    render(<TalkToUsVoiceWidget />);
    await settle();
    expect(screen.getByText("Talk to us").className).toContain("atlas-voice-pill");
    expect(document.body.hasAttribute(VOICE_ENABLED_BODY_ATTR)).toBe(true);
  });

  it("the support drawer opens the voice dialog through the event", async () => {
    render(<MemoryRouter><TalkToUsVoiceWidget /><SupportWidget /></MemoryRouter>);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /chat with us/i }));
    fireEvent.click(screen.getByTestId("support-drawer-talk-to-us"));
    await settle();
    expect(screen.getByRole("dialog", { name: "Talk to us" })).toBeTruthy();
  });

  it("the drawer offers no voice entry when voice is not enabled", () => {
    render(<MemoryRouter><SupportWidget /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /chat with us/i }));
    expect(screen.queryByTestId("support-drawer-talk-to-us")).toBeNull();
    window.dispatchEvent(new CustomEvent(OPEN_VOICE_EVENT));
  });
});
