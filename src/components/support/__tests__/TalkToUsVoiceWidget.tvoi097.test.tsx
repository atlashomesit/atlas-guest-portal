import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { settle } from "@/test/settle";
import TalkToUsVoiceWidget, { UNCLEAR_TURN } from "../TalkToUsVoiceWidget";

vi.mock("@/runtime-config", () => ({ getApiBaseUrl: () => "http://localhost:5120" }));
vi.mock("@/api/client", () => ({ getApiHeaders: () => ({ "X-Tenant-Slug": "coorg-mist" }) }));

describe("TVOI-097: silent mic attempts reach the poor-audio fallback", () => {
  it("sends the unclear marker twice, shows no guest bubble and offers WhatsApp on the second", async () => {
    const recs: Array<{ onerror: ((e: { error: string }) => void) | null }> = [];
    class FakeRecognition {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend = null;
      start() {
        recs.push(this);
      }
      stop() {}
    }
    vi.stubGlobal("SpeechRecognition", FakeRecognition);
    const sent: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes("/api/public/voice/config")) return { ok: true, json: async () => ({ enabled: true }) };
        sent.push(JSON.parse(String(init?.body)).transcript);
        return {
          ok: true,
          json: async () =>
            sent.length === 1 ? { reply: "Say it again?" } : { reply: "Chat on WhatsApp instead?", followUpUrl: "https://wa.me/919876543210" },
        };
      }),
    );

    render(<TalkToUsVoiceWidget />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /talk to us/i }));
    for (const reply of ["Say it again?", "Chat on WhatsApp instead?"]) {
      fireEvent.click(screen.getByTestId("voice-mic"));
      act(() => recs[recs.length - 1].onerror?.({ error: "no-speech" }));
      await settle();
      expect(screen.getByText(reply)).toBeTruthy();
    }

    expect(sent).toEqual([UNCLEAR_TURN, UNCLEAR_TURN]);
    expect(screen.queryByTestId("voice-turn-guest")).toBeNull();
    expect(screen.getByTestId("voice-follow-up").getAttribute("href")).toBe("https://wa.me/919876543210");

    // A denied microphone is not "unclear audio": nothing is sent.
    fireEvent.click(screen.getByTestId("voice-mic"));
    act(() => recs[recs.length - 1].onerror?.({ error: "not-allowed" }));
    expect(sent).toHaveLength(2);
  });
});
