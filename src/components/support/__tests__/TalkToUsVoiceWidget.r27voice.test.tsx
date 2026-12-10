import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { settle } from "@/test/settle";
import TalkToUsVoiceWidget, { pickIndianVoice } from "../TalkToUsVoiceWidget";

vi.mock("@/runtime-config", () => ({
  getApiBaseUrl: () => "http://localhost:5120",
}));
vi.mock("@/api/client", () => ({
  getApiHeaders: () => ({ "X-Tenant-Slug": "coorg-mist" }),
}));

type FakeVoice = { name: string; lang: string };

function voice(name: string, lang = "en-IN"): FakeVoice {
  return { name, lang };
}

describe("TVOI-105: Talk to us picks a voice that matches the persona gender", () => {
  const spoken: Array<{ text: string; lang: string; pitch: number; voiceName: string | null }> = [];
  let voices: FakeVoice[] = [];

  beforeEach(() => {
    spoken.length = 0;
    vi.restoreAllMocks();
    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      pitch = 1;
      voice: FakeVoice | null = null;
      constructor(t: string) {
        this.text = t;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        cancel: vi.fn(),
        getVoices: () => voices,
        speak: (u: FakeUtterance) =>
          spoken.push({ text: u.text, lang: u.lang, pitch: u.pitch, voiceName: u.voice?.name ?? null }),
      },
      configurable: true,
    });
  });

  it("male gender picks the male Indian voice and female gender picks the female one", () => {
    voices = [voice("Microsoft Heera - English (India)"), voice("Microsoft Ravi - English (India)")];
    expect(pickIndianVoice("en-IN", "male")?.name).toBe("Microsoft Ravi - English (India)");
    expect(pickIndianVoice("en-IN", "female")?.name).toBe("Microsoft Heera - English (India)");
    // No gender argument keeps the previous pick: the first same-language voice.
    expect(pickIndianVoice("en-IN")?.name).toBe("Microsoft Heera - English (India)");
  });

  it("with only a female voice, a male persona speaks at pitch 0.7", async () => {
    voices = [voice("Microsoft Heera - English (India)")];
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/api/public/voice/config")) {
        return {
          ok: true,
          json: async () => ({
            enabled: true,
            allowedLanguages: "en-IN",
            voicePersonaKey: "arjun_concise_in",
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ reply: "Hello, how can I help?", text: "Hello, how can I help?", spokenText: "Hello, how can I help?" }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TalkToUsVoiceWidget />);
    await settle();

    const openBtn = screen.getByRole("button", { name: /talk to us/i });
    fireEvent.click(openBtn);

    const input = screen.getByLabelText("Type your question");
    fireEvent.change(input, { target: { value: "hello" } });
    fireEvent.submit(input.closest("form")!);
    await settle();

    expect(screen.getByTestId("voice-turn-agent")).toHaveTextContent("Hello, how can I help?");
    expect(spoken.length).toBe(1);
    expect(spoken[0].voiceName).toBe("Microsoft Heera - English (India)");
    expect(spoken[0].pitch).toBe(0.7);
  });
});
