import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TalkToUsVoiceWidget, { buildJsgfVocabularyGrammar } from "./TalkToUsVoiceWidget";
import { settle } from "@/test/settle";

vi.mock("@/runtime-config", () => ({ getApiBaseUrl: () => "https://api.test" }));
vi.mock("@/api/client", () => ({ getApiHeaders: () => ({ "X-Tenant-Slug": "coorg-mist" }) }));

type Json = Record<string, unknown>;
const res = (ok: boolean, body: Json = {}) => ({ ok, status: ok ? 200 : 404, json: async () => body }) as Response;

describe("TalkToUsVoiceWidget vocabularyTerms SpeechGrammarList (TVOI-122)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as unknown as Json).SpeechRecognition;
    delete (window as unknown as Json).webkitSpeechRecognition;
    delete (window as unknown as Json).SpeechGrammarList;
    delete (window as unknown as Json).webkitSpeechGrammarList;
  });

  it("builds a clean JSGF V1.0 landmarks grammar and returns null when empty", () => {
    expect(buildJsgfVocabularyGrammar([])).toBeNull();
    expect(buildJsgfVocabularyGrammar(null)).toBeNull();

    const jsgf = buildJsgfVocabularyGrammar(["Abbey Falls", "Madikeri; Fort", "abbey falls", "Raja Seat"]);
    expect(jsgf).toBe("#JSGF V1.0; grammar landmarks; public <term> = Abbey Falls | Madikeri Fort | Raja Seat;");
  });

  it("attaches SpeechGrammarList with vocabularyTerms before recognition.start()", async () => {
    const events: string[] = [];
    const addFromString = vi.fn((grammar: string, weight?: number) => {
      events.push(`addFromString:${weight}:${grammar}`);
    });
    class FakeGrammarList {
      addFromString = addFromString;
    }

    const rec: Record<string, unknown> = {
      lang: "",
      interimResults: false,
      continuous: false,
      grammars: undefined,
      onresult: null,
      onerror: null,
      onend: null,
      start: vi.fn(() => {
        events.push(rec.grammars ? "start:with-grammars" : "start:no-grammars");
      }),
      stop: vi.fn(),
      abort: vi.fn(),
    };
    (window as unknown as Json).webkitSpeechRecognition = function () {
      return rec;
    };
    (window as unknown as Json).webkitSpeechGrammarList = FakeGrammarList;

    fetchMock.mockResolvedValueOnce(
      res(true, {
        enabled: true,
        vocabularyTerms: ["Abbey Falls", "Coorg Mist Retreat", "Raja Seat"],
      }),
    );

    render(<TalkToUsVoiceWidget />);
    await settle();

    fireEvent.click(screen.getByText("Talk to us"));
    fireEvent.click(screen.getByTestId("voice-mic"));

    expect(addFromString).toHaveBeenCalledWith(
      "#JSGF V1.0; grammar landmarks; public <term> = Abbey Falls | Coorg Mist Retreat | Raja Seat;",
      1,
    );
    expect(rec.grammars).toBeInstanceOf(FakeGrammarList);
    expect(events).toEqual([
      "addFromString:1:#JSGF V1.0; grammar landmarks; public <term> = Abbey Falls | Coorg Mist Retreat | Raja Seat;",
      "start:with-grammars",
    ]);
  });

  it("starts recognition cleanly when SpeechGrammarList is unavailable", async () => {
    const start = vi.fn();
    const rec = {
      lang: "",
      interimResults: false,
      continuous: false,
      onresult: null,
      onerror: null,
      onend: null,
      start,
      stop: vi.fn(),
      abort: vi.fn(),
    };
    (window as unknown as Json).SpeechRecognition = function () {
      return rec;
    };

    fetchMock.mockResolvedValueOnce(
      res(true, {
        enabled: true,
        vocabularyTerms: ["Abbey Falls"],
      }),
    );

    render(<TalkToUsVoiceWidget />);
    await settle();

    fireEvent.click(screen.getByText("Talk to us"));
    fireEvent.click(screen.getByTestId("voice-mic"));

    expect(start).toHaveBeenCalledTimes(1);
  });
});
