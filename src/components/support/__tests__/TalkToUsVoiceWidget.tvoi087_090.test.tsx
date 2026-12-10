import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { settle } from "@/test/settle";
import TalkToUsVoiceWidget from "../TalkToUsVoiceWidget";

vi.mock("@/runtime-config", () => ({
  getApiBaseUrl: () => "http://localhost:5120",
}));
vi.mock("@/api/client", () => ({
  getApiHeaders: () => ({ "X-Tenant-Slug": "coorg-mist" }),
}));

describe("TVOI-087 & TVOI-090: TalkToUsVoiceWidget speaks pronunciation-adjusted spokenText and supports Tamil & Kannada from server table", () => {
  const spokenUtterances: Array<{ text: string; lang: string }> = [];

  beforeEach(() => {
    spokenUtterances.length = 0;
    vi.restoreAllMocks();
    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      pitch = 1;
      voice: unknown = null;
      constructor(t: string) {
        this.text = t;
      }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        cancel: vi.fn(),
        getVoices: () => [],
        speak: (u: { text: string; lang: string }) => spokenUtterances.push({ text: u.text, lang: u.lang }),
      },
      configurable: true,
    });
  });

  it("renders Tamil & Kannada from allowedLanguages and speaks spokenText while displaying clean reply", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/api/public/voice/config")) {
        return {
          ok: true,
          json: async () => ({
            enabled: true,
            allowedLanguages: "en-IN,hi-IN,te-IN,ta-IN,kn-IN",
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          reply: "Welcome to Kudremukh Mist Retreat!",
          text: "Welcome to Koo-dray-mook Mist Retreat!",
          spokenText: "Welcome to Koo-dray-mook Mist Retreat!",
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<TalkToUsVoiceWidget />);
    await settle();

    const openBtn = screen.getByRole("button", { name: /talk to us/i });
    fireEvent.click(openBtn);

    expect(screen.getByTestId("voice-lang-ta-IN")).toBeInTheDocument();
    expect(screen.getByTestId("voice-lang-kn-IN")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("voice-lang-ta-IN"));
    const input = screen.getByLabelText("Type your question");
    fireEvent.change(input, { target: { value: "வணக்கம்" } });
    fireEvent.submit(input.closest("form")!);
    await settle();

    expect(screen.getByTestId("voice-turn-agent")).toHaveTextContent("Welcome to Kudremukh Mist Retreat!");
    expect(spokenUtterances.length).toBe(1);
    expect(spokenUtterances[0].text).toBe("Welcome to Koo-dray-mook Mist Retreat!");
    expect(spokenUtterances[0].lang).toBe("ta-IN");
  });
});
