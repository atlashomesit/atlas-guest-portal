import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import TalkToUsVoiceWidget, { pickIndianVoice } from "../TalkToUsVoiceWidget";

vi.mock("@/runtime-config", () => ({
  getApiBaseUrl: () => "http://localhost:5120",
}));
vi.mock("@/api/client", () => ({
  getApiHeaders: () => ({ "X-Tenant-Slug": "coorg-mist" }),
}));

type FakeVoice = { name: string; lang: string };

const voice = (name: string, lang = "en-IN"): FakeVoice => ({ name, lang });

describe("TVOI-105: browser voice follows the persona gender", () => {
  const spoken: Array<{ text: string; lang: string; pitch: number; voiceName: string | null }> = [];
  let voices: FakeVoice[] = [];
  let getVoicesSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    spoken.length = 0;
    voices = [];
    getVoicesSpy = vi.fn(() => voices);
    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      pitch = 1;
      voice: { name: string } | null = null;
      constructor(t: string) {
        this.text = t;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        cancel: vi.fn(),
        getVoices: getVoicesSpy,
        speak: (u: { text: string; lang: string; pitch: number; voice: { name: string } | null }) =>
          spoken.push({ text: u.text, lang: u.lang, pitch: u.pitch, voiceName: u.voice?.name ?? null }),
      },
      configurable: true,
    });
  });

  it("pickIndianVoice returns the male voice for male and the female voice for female", () => {
    voices = [voice("Microsoft Heera - English (India)"), voice("Microsoft Ravi - English (India)")];
    Object.defineProperty(window, "speechSynthesis", {
      value: { cancel: vi.fn(), getVoices: () => voices, speak: vi.fn() },
      configurable: true,
    });
    expect(pickIndianVoice("en-IN", "male")?.name).toBe("Microsoft Ravi - English (India)");
    expect(pickIndianVoice("en-IN", "female")?.name).toBe("Microsoft Heera - English (India)");
    expect(pickIndianVoice("en-IN")?.name).toBe("Microsoft Heera - English (India)");
  });

  async function runTurn(personaKey: string): Promise<void> {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/api/public/voice/config")) {
        return {
          ok: true,
          json: async () => ({ enabled: true, voicePersonaKey: personaKey, allowedLanguages: "en-IN,hi-IN" }),
        };
      }
      return { ok: true, json: async () => ({ reply: "Sure, here you go.", spokenText: "Sure, here you go." }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TalkToUsVoiceWidget />);
    fireEvent.click(await screen.findByRole("button", { name: /talk to us/i }));
    const input = screen.getByLabelText("Type your question");
    fireEvent.change(input, { target: { value: "Do you have parking?" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => {
      expect(screen.getByTestId("voice-turn-agent")).toHaveTextContent("Sure, here you go.");
    });
  }

  it("loads the browser voice list once when the panel opens", async () => {
    voices = [voice("Microsoft Heera - English (India)")];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ enabled: true, allowedLanguages: "en-IN" }) })),
    );
    render(<TalkToUsVoiceWidget />);
    fireEvent.click(await screen.findByRole("button", { name: /talk to us/i }));
    await waitFor(() => expect(getVoicesSpy).toHaveBeenCalled());
  });

  it("a male persona speaks with the male Indian voice when the device has one", async () => {
    voices = [voice("Microsoft Heera - English (India)"), voice("Microsoft Ravi - English (India)")];
    await runTurn("arjun_concise_in");
    expect(spoken.length).toBe(1);
    expect(spoken[0].voiceName).toBe("Microsoft Ravi - English (India)");
    expect(spoken[0].pitch).toBeCloseTo(0.92);
  });

  it("a female persona speaks with the female Indian voice", async () => {
    voices = [voice("Microsoft Heera - English (India)"), voice("Microsoft Ravi - English (India)")];
    await runTurn("saanvi_warm_in");
    expect(spoken.length).toBe(1);
    expect(spoken[0].voiceName).toBe("Microsoft Heera - English (India)");
  });

  it("a male persona with only a female voice speaks deeper (pitch 0.7)", async () => {
    voices = [voice("Microsoft Heera - English (India)")];
    await runTurn("rohan_friendly_in");
    expect(spoken.length).toBe(1);
    expect(spoken[0].voiceName).toBe("Microsoft Heera - English (India)");
    expect(spoken[0].pitch).toBeCloseTo(0.7);
  });
});
