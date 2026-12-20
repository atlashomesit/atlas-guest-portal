import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TalkToUsVoiceWidget from "./TalkToUsVoiceWidget";
import { settle } from "@/test/settle";

vi.mock("@/runtime-config", () => ({ getApiBaseUrl: () => "https://api.test" }));
vi.mock("@/api/client", () => ({ getApiHeaders: () => ({ "X-Tenant-Slug": "coorg-mist" }) }));

type Json = Record<string, unknown>;
const res = (ok: boolean, body: Json = {}) => ({ ok, status: ok ? 200 : 404, json: async () => body }) as Response;

describe("TalkToUsVoiceWidget browser audio recording (TVOI-125)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let originalMediaDevices: MediaDevices | undefined;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    originalMediaDevices = navigator.mediaDevices;
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as unknown as Json).webkitSpeechRecognition;
    delete (window as unknown as Json).MediaRecorder;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: originalMediaDevices,
    });
  });

  it("captures MediaRecorder audio chunks when recordingEnabled is true and uploads multipart/form-data on session end", async () => {
    const stopTrack = vi.fn();
    const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });

    class FakeMediaRecorder {
      static isTypeSupported = (m: string) => m === "audio/webm";
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data?: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start = vi.fn(() => {
        this.state = "recording";
        this.ondataavailable?.({ data: new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3])], { type: "audio/webm" }) });
      });
      stop = vi.fn(() => {
        this.state = "inactive";
        this.onstop?.();
      });
    }
    (window as unknown as Json).MediaRecorder = FakeMediaRecorder;

    const rec = {
      lang: "",
      interimResults: false,
      continuous: false,
      onresult: null as ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null,
      onerror: null,
      onend: null,
      start: vi.fn(),
      stop: vi.fn(),
      abort: vi.fn(),
    };
    (window as unknown as Json).webkitSpeechRecognition = function () {
      return rec;
    };

    fetchMock
      .mockResolvedValueOnce(res(true, { enabled: true, recordingEnabled: true }))
      .mockResolvedValueOnce(res(true, { reply: "Valley View Suite is open." }))
      .mockResolvedValueOnce(res(true, { ok: true, recordingUploaded: true }));

    render(<TalkToUsVoiceWidget />);
    await settle();

    const voiceStyle = screen.getByTestId("guest-voice-widget").getAttribute("style") ?? "";
    expect(voiceStyle).toContain("--atlas-cookie-bar-h");
    expect(voiceStyle).toContain("--pp-sticky-bar-offset");

    fireEvent.click(screen.getByText("Talk to us"));
    fireEvent.click(screen.getByTestId("voice-mic"));
    await settle();

    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    await act(async () => {
      rec.onresult?.({ results: [[{ transcript: "Is Valley View open?" }]] });
    });
    await settle();

    fireEvent.click(screen.getByTestId("voice-hangup"));
    await settle();

    expect(stopTrack).toHaveBeenCalledTimes(1);
    const recordingCall = fetchMock.mock.calls.find(([url]) => url === "https://api.test/api/public/voice/recording");
    expect(recordingCall).toBeTruthy();
    const [, init] = recordingCall!;
    expect((init as RequestInit).method).toBe("POST");
    const form = (init as RequestInit).body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("surface")).toBe("guest");
    expect(typeof form.get("sessionId")).toBe("string");
    const uploadedAudio = form.get("audio") as File;
    expect(uploadedAudio).toBeTruthy();
    expect(uploadedAudio.size).toBeGreaterThan(0);
  });

  it("degrades gracefully to transcript-only when mic permission is denied or recordingEnabled is false", async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new Error("NotAllowedError"));
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
    (window as unknown as Json).MediaRecorder = class {
      state = "inactive";
      start = vi.fn();
      stop = vi.fn();
    };

    const rec = {
      lang: "",
      interimResults: false,
      continuous: false,
      onresult: null,
      onerror: null,
      onend: null,
      start: vi.fn(),
      stop: vi.fn(),
      abort: vi.fn(),
    };
    (window as unknown as Json).webkitSpeechRecognition = function () {
      return rec;
    };

    fetchMock
      .mockResolvedValueOnce(res(true, { enabled: true, recordingEnabled: true }))
      .mockResolvedValueOnce(res(true, { reply: "Still working via text/speech." }));

    render(<TalkToUsVoiceWidget />);
    await settle();

    const voiceStyle = screen.getByTestId("guest-voice-widget").getAttribute("style") ?? "";
    expect(voiceStyle).toContain("--atlas-cookie-bar-h");
    expect(voiceStyle).toContain("--pp-sticky-bar-offset");

    fireEvent.click(screen.getByText("Talk to us"));
    fireEvent.click(screen.getByTestId("voice-mic"));
    await settle();

    expect(rec.start).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText("Type your question"), { target: { value: "Hello" } });
    fireEvent.click(screen.getByText("Send"));
    await settle();
    expect(screen.getByText("Still working via text/speech.")).toBeTruthy();

    fireEvent.click(screen.getByTestId("voice-hangup"));
    await settle();
    expect(fetchMock.mock.calls.some(([url]) => url === "https://api.test/api/public/voice/recording")).toBe(false);
  });

  it("stops resolved MediaStream tracks immediately if caller hangs up while getUserMedia is still pending", async () => {
    const stopTrack = vi.fn();
    let resolveMedia!: (s: MediaStream) => void;
    const pendingStreamPromise = new Promise<MediaStream>((resolve) => {
      resolveMedia = resolve;
    });
    const getUserMedia = vi.fn().mockReturnValue(pendingStreamPromise);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
    const recorderStart = vi.fn();
    (window as unknown as Json).MediaRecorder = class {
      state = "inactive";
      start = recorderStart;
      stop = vi.fn();
    };
    (window as unknown as Json).webkitSpeechRecognition = function () {
      return {
        lang: "",
        interimResults: false,
        continuous: false,
        onresult: null,
        onerror: null,
        onend: null,
        start: vi.fn(),
        stop: vi.fn(),
        abort: vi.fn(),
      };
    };

    fetchMock.mockResolvedValueOnce(res(true, { enabled: true, recordingEnabled: true }));

    render(<TalkToUsVoiceWidget />);
    await settle();

    const voiceStyle = screen.getByTestId("guest-voice-widget").getAttribute("style") ?? "";
    expect(voiceStyle).toContain("--atlas-cookie-bar-h");
    expect(voiceStyle).toContain("--pp-sticky-bar-offset");

    fireEvent.click(screen.getByText("Talk to us"));
    fireEvent.click(screen.getByTestId("voice-mic"));
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    // Caller hangs up BEFORE getUserMedia resolves
    fireEvent.click(screen.getByTestId("voice-hangup"));
    await settle();

    // Now getUserMedia resolves late — track.stop() must fire immediately and MediaRecorder must NOT start!
    await act(async () => {
      resolveMedia({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream);
    });
    await settle();

    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(recorderStart).not.toHaveBeenCalled();
  });
});
