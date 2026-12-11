import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { settle } from "@/test/settle";
import TalkToUsVoiceWidget from "../TalkToUsVoiceWidget";

vi.mock("@/runtime-config", () => ({ getApiBaseUrl: () => "http://localhost:5120" }));
vi.mock("@/api/client", () => ({ getApiHeaders: () => ({ "X-Tenant-Slug": "coorg-mist" }) }));

describe("TVOI-094: the widget follows the caller's language mid-call", () => {
  const spoken: string[] = [];
  const sent: string[] = [];

  beforeEach(() => {
    spoken.length = 0;
    sent.length = 0;
    class FakeUtterance {
      lang = "";
      rate = 1;
      pitch = 1;
      voice: unknown = null;
      constructor(public text: string) {}
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: FakeUtterance, configurable: true });
    Object.defineProperty(window, "speechSynthesis", {
      value: { cancel: vi.fn(), getVoices: () => [], speak: (u: { lang: string }) => spoken.push(u.lang) },
      configurable: true,
    });
  });

  it("speaks the reply in the detected language and sends it on the next turn", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes("/api/public/voice/config")) {
          return { ok: true, json: async () => ({ enabled: true, allowedLanguages: "en-IN,hi-IN,te-IN" }) };
        }
        sent.push(JSON.parse(String(init?.body)).language);
        return { ok: true, json: async () => ({ reply: "जवाब", language: "hi" }) };
      }),
    );
    render(<TalkToUsVoiceWidget />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /talk to us/i }));
    const input = screen.getByLabelText("Type your question");

    fireEvent.change(input, { target: { value: "कितना है" } });
    fireEvent.submit(input.closest("form")!);
    await settle();
    expect(spoken).toEqual(["hi-IN"]);

    fireEvent.change(input, { target: { value: "और बताइए" } });
    fireEvent.submit(input.closest("form")!);
    await settle();
    expect(sent).toEqual(["en-IN", "hi-IN"]);
  });
});
