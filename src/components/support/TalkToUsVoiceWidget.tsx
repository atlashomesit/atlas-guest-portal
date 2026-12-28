import React, { useCallback, useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "@/runtime-config";
import { getApiHeaders } from "@/api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { OPEN_VOICE_EVENT, VOICE_ENABLED_BODY_ATTR } from "@/components/property/propertyHelpEvents";
import "./TalkToUsVoiceWidget.css";

/**
 * Website "Talk to us" live browser voice widget (founder ruling 2026-11-19, point 4).
 * Renders NOTHING unless GET /api/public/voice/config?surface=guest answers { enabled: true }:
 * a disabled flag, a 404 or a network error all leave the page untouched (no dead button).
 */

type Turn = { role: "guest" | "agent"; text: string };

type SpeechGrammarListLike = {
  addFromString: (grammar: string, weight?: number) => void;
};

type MediaRecorderDataEvent = { data?: Blob };

type MediaRecorderLike = {
  state: string;
  mimeType?: string;
  ondataavailable: ((e: MediaRecorderDataEvent) => void) | null;
  onstop: (() => void) | null;
  onerror?: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type MediaRecorderCtorLike = {
  new (stream: MediaStream, options?: { mimeType?: string }): MediaRecorderLike;
  isTypeSupported?: (mimeType: string) => boolean;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  grammars?: SpeechGrammarListLike;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

type SpeechWindow = {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  SpeechGrammarList?: new () => SpeechGrammarListLike;
  webkitSpeechGrammarList?: new () => SpeechGrammarListLike;
};

/**
 * TVOI-122: Builds a JSGF V1.0 grammar string from tenant ASR vocabulary boost terms
 * so browsers supporting SpeechGrammarList / webkitSpeechGrammarList boost local property names and landmarks.
 */
export function buildJsgfVocabularyGrammar(terms?: ReadonlyArray<string> | null): string | null {
  if (!terms || terms.length === 0) return null;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of terms) {
    if (typeof raw !== "string") continue;
    const sanitized = raw
      .replace(/[;=|<>#/*[\]()\r\n]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (sanitized.length < 2 || sanitized.length > 64) continue;
    const lower = sanitized.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    cleaned.push(sanitized);
    if (cleaned.length >= 50) break;
  }
  if (cleaned.length === 0) return null;
  return `#JSGF V1.0; grammar landmarks; public <term> = ${cleaned.join(" | ")};`;
}

export type VoiceLanguage = "en-IN" | "hi-IN" | "te-IN" | "ta-IN" | "kn-IN";

export type VoicePersonaKey =
  | "saanvi_warm_in"
  | "arjun_concise_in"
  | "meera_hospitality_in"
  | "rohan_friendly_in";

export interface VoicePersonaProfile {
  label: string;
  rate: number;
  pitch: number;
  preferredGender: "female" | "male";
}

export const VOICE_PERSONA_PROFILES: Record<VoicePersonaKey, VoicePersonaProfile> = {
  saanvi_warm_in: { label: "Saanvi", rate: 0.98, pitch: 1.06, preferredGender: "female" },
  arjun_concise_in: { label: "Arjun", rate: 1.05, pitch: 0.92, preferredGender: "male" },
  meera_hospitality_in: { label: "Meera", rate: 0.96, pitch: 1.04, preferredGender: "female" },
  rohan_friendly_in: { label: "Rohan", rate: 1.02, pitch: 0.96, preferredGender: "male" },
};

export function resolveVoicePersona(key?: string | null): VoicePersonaProfile | null {
  if (!key) return null;
  return (VOICE_PERSONA_PROFILES as Record<string, VoicePersonaProfile | undefined>)[key] ?? null;
}

export const VOICE_LANGUAGE_OPTIONS: ReadonlyArray<{ code: VoiceLanguage; label: string }> = [
  { code: "en-IN", label: "English" },
  { code: "hi-IN", label: "हिंदी" },
  { code: "te-IN", label: "తెలుగు" },
  { code: "ta-IN", label: "தமிழ்" },
  { code: "kn-IN", label: "ಕನ್ನಡ" },
];

export const VOICE_DISCLOSURE =
  "Hi, I'm the AI voice assistant for this property — you can ask for a person or a human callback at any time.";

/** TVOI-097: what a silent mic attempt sends; the API asks to repeat once, then offers WhatsApp. Same text as the server. */
export const UNCLEAR_TURN = "[unclear audio]";

const newSessionId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const FEMALE_VOICE_NAME = /\bfemale\b|neerja|heera|swara|shruti|pallavi|sapna|veena|lekha|kalpana|aditi|raveena/i;
const MALE_VOICE_NAME = /\bmale\b|prabhat|ravi|hemant|madhur|mohan|valluvar|gagan|rishi/i;

/**
 * TVOI-105: among the same language candidates as before, prefer a voice whose name matches the persona gender.
 * With no gender match the result is exactly the previous pick.
 */
export function pickIndianVoice(lang: VoiceLanguage = "en-IN", gender?: "female" | "male"): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis?.getVoices?.() ?? [];
  const lower = lang.toLowerCase();
  const prefix = lower.split("-")[0];
  const candidates = [
    ...voices.filter((v) => v.lang?.toLowerCase() === lower),
    ...voices.filter((v) => v.lang?.toLowerCase().startsWith(`${prefix}-`)),
    ...voices.filter((v) => v.lang?.toLowerCase() === "en-in"),
    ...voices.filter((v) => v.lang?.toLowerCase().startsWith("en-in")),
  ];
  if (gender) {
    const pattern = gender === "male" ? MALE_VOICE_NAME : FEMALE_VOICE_NAME;
    const genderMatch = candidates.find((v) => pattern.test(v.name ?? ""));
    if (genderMatch) return genderMatch;
  }
  return candidates[0];
}

export interface TalkToUsVoiceWidgetProps {
  /** True on checkout: no floating pill (it covered form fields); the page has its own entry. */
  hideLauncher?: boolean;
  listingId?: number | string | null;
}

export default function TalkToUsVoiceWidget({ listingId, hideLauncher = false }: TalkToUsVoiceWidgetProps): React.ReactElement | null {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [slowLookup, setSlowLookup] = useState(false);
  const [listening, setListening] = useState(false);
  const [language, setLanguage] = useState<VoiceLanguage>("en-IN");
  const [allowedLanguages, setAllowedLanguages] = useState<ReadonlyArray<{ code: VoiceLanguage; label: string }>>(VOICE_LANGUAGE_OPTIONS);
  const [personaKey, setPersonaKey] = useState<string | null>(null);
  const [vocabularyTerms, setVocabularyTerms] = useState<ReadonlyArray<string>>([]);
  const [recordingEnabled, setRecordingEnabled] = useState(false);
  const [followUpUrl, setFollowUpUrl] = useState<string | null>(null);
  const [showRating, setShowRating] = useState(false);
  const [rating, setRating] = useState<number>(0);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingSubmitting, setRatingSubmitting] = useState(false);
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const sessionId = useRef<string>(newSessionId());
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const inFlightController = useRef<AbortController | null>(null);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorderLike | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordingGenRef = useRef<number>(0);
  const recordedChunksRef = useRef<Blob[]>([]);
  const uploadedSessionIdsRef = useRef<Set<string>>(new Set());

  const uploadRecordedAudio = useCallback((sid: string, chunks: Blob[], rawMime?: string) => {
    if (!sid || chunks.length === 0 || uploadedSessionIdsRef.current.has(sid)) return;
    const baseMime = (rawMime ?? chunks[0]?.type ?? "audio/webm").split(";")[0].trim().toLowerCase() || "audio/webm";
    const blob = new Blob(chunks, { type: baseMime });
    if (blob.size <= 0 || blob.size > 10 * 1024 * 1024) return;
    uploadedSessionIdsRef.current.add(sid);
    const ext =
      baseMime === "audio/ogg"
        ? "ogg"
        : baseMime === "audio/mp4"
          ? "m4a"
          : baseMime === "audio/mpeg"
            ? "mp3"
            : baseMime === "audio/wav"
              ? "wav"
              : "webm";
    const form = new FormData();
    form.append("surface", "guest");
    form.append("sessionId", sid);
    form.append("audio", blob, `voice-${sid}.${ext}`);
    void fetch(`${getApiBaseUrl()}/api/public/voice/recording`, {
      method: "POST",
      headers: { ...getApiHeaders() },
      body: form,
    }).catch(() => {
      /* best-effort upload: never block caller */
    });
  }, []);

  const stopMediaRecording = useCallback(
    (shouldUpload: boolean) => {
      recordingGenRef.current += 1;
      const sid = sessionId.current;
      const recorder = mediaRecorderRef.current;
      const stream = mediaStreamRef.current;
      mediaRecorderRef.current = null;
      mediaStreamRef.current = null;

      const releaseStream = () => {
        try {
          stream?.getTracks?.().forEach((t) => t.stop?.());
        } catch {
          /* already released */
        }
      };

      if (!recorder) {
        releaseStream();
        const pending = recordedChunksRef.current.splice(0);
        if (shouldUpload && pending.length > 0) uploadRecordedAudio(sid, pending);
        return;
      }

      const rawMime = recorder.mimeType;
      let finalized = false;
      const finalize = () => {
        if (finalized) return;
        finalized = true;
        releaseStream();
        const chunks = recordedChunksRef.current.splice(0);
        if (shouldUpload && chunks.length > 0) {
          uploadRecordedAudio(sid, chunks, rawMime);
        }
      };

      if (recorder.state && recorder.state !== "inactive") {
        recorder.onstop = finalize;
        try {
          recorder.stop();
        } catch {
          finalize();
        }
        if (recorder.state === "inactive") {
          finalize();
        }
      } else {
        finalize();
      }
    },
    [uploadRecordedAudio],
  );

  const startMediaRecordingIfEnabled = useCallback(async () => {
    if (!recordingEnabled || mediaRecorderRef.current) return;
    if (typeof window === "undefined") return;
    const RecorderCtor = (window as unknown as { MediaRecorder?: MediaRecorderCtorLike }).MediaRecorder;
    const getUserMedia = typeof navigator !== "undefined" ? navigator.mediaDevices?.getUserMedia : undefined;
    if (!RecorderCtor || typeof getUserMedia !== "function") return;
    const gen = ++recordingGenRef.current;
    try {
      const stream = await getUserMedia.call(navigator.mediaDevices, { audio: true });
      if (recordingGenRef.current !== gen || mediaRecorderRef.current) {
        try {
          stream?.getTracks?.().forEach((t) => t.stop?.());
        } catch {
          /* already stopped */
        }
        return;
      }
      const preferredMimes = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg", "audio/mp4"];
      const pickedMime =
        typeof RecorderCtor.isTypeSupported === "function"
          ? preferredMimes.find((m) => RecorderCtor.isTypeSupported?.(m))
          : undefined;
      const recorder = pickedMime ? new RecorderCtor(stream, { mimeType: pickedMime }) : new RecorderCtor(stream);
      recorder.ondataavailable = (e) => {
        if (e?.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };
      recorder.start();
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
    } catch {
      /* graceful degradation to transcript-only when mic capture or MediaRecorder is unavailable */
    }
  }, [recordingEnabled]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/public/voice/config?surface=guest`, { headers: getApiHeaders() });
        if (!res.ok) return;
        const body = (await res.json()) as {
          enabled?: boolean;
          voicePersonaKey?: string | null;
          allowedLanguages?: string | null;
          vocabularyTerms?: string[] | null;
          recordingEnabled?: boolean;
        };
        if (!cancelled && body?.enabled === true) {
          setEnabled(true);
          if (body.voicePersonaKey) setPersonaKey(body.voicePersonaKey);
          if (body.recordingEnabled === true) setRecordingEnabled(true);
          if (Array.isArray(body.vocabularyTerms) && body.vocabularyTerms.length > 0) {
            setVocabularyTerms(body.vocabularyTerms.filter((t): t is string => typeof t === "string" && t.trim().length > 0));
          }
          if (body.allowedLanguages) {
            const serverLocales = body.allowedLanguages
              .split(",")
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean);
            const filtered = VOICE_LANGUAGE_OPTIONS.filter((opt) =>
              serverLocales.includes(opt.code.toLowerCase()) || serverLocales.includes(opt.code.split("-")[0].toLowerCase()),
            );
            if (filtered.length > 0) setAllowedLanguages(filtered);
          }
        }
      } catch {
        /* fail-safe: stay hidden */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const interruptPlaybackAndPending = useCallback(() => {
    window.speechSynthesis?.cancel?.();
    if (inFlightController.current) {
      inFlightController.current.abort();
      inFlightController.current = null;
    }
    if (slowTimer.current) {
      clearTimeout(slowTimer.current);
      slowTimer.current = null;
    }
    setSlowLookup(false);
  }, []);

  const stopAudio = useCallback(() => {
    const rec = recognition.current;
    recognition.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        (rec.abort ?? rec.stop).call(rec);
      } catch {
        /* already stopped */
      }
    }
    setListening(false);
    interruptPlaybackAndPending();
  }, [interruptPlaybackAndPending]);

  useEffect(
    () => () => {
      stopAudio();
      stopMediaRecording(false);
    },
    [stopAudio, stopMediaRecording],
  );

  // TVOI-105: Chrome loads the voice list lazily; ask once when the panel opens so the first reply has the list.
  useEffect(() => {
    if (open) window.speechSynthesis?.getVoices?.();
  }, [open]);

  const send = useCallback(
    async (raw: string) => {
      const transcript = raw.trim();
      if (!transcript) return;
      interruptPlaybackAndPending();
      const controller = new AbortController();
      inFlightController.current = controller;
      if (transcript !== UNCLEAR_TURN) setTurns((t) => [...t, { role: "guest", text: transcript }]);
      setDraft("");
      setBusy(true);
      slowTimer.current = setTimeout(() => {
        setSlowLookup(true);
      }, 1200);
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/public/voice/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getApiHeaders() },
          signal: controller.signal,
          body: JSON.stringify({ surface: "guest", sessionId: sessionId.current, transcript, listingId: listingId ?? null, language }),
        });
        if (controller.signal.aborted) return;
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { reply?: string; text?: string; spokenText?: string | null; followUpUrl?: string | null; language?: string | null };
        if (controller.signal.aborted) return;
        const reply = body.reply ?? body.text ?? "";
        const spokenReply = body.spokenText ?? body.text ?? reply;
        // TVOI-094: the caller switched language mid-call; speak this reply and listen next in that language.
        const replyLanguage =
          allowedLanguages.find((o) => body.language && o.code.startsWith(`${body.language}-`))?.code ?? language;
        if (replyLanguage !== language) setLanguage(replyLanguage);
        if (reply) {
          setTurns((t) => [...t, { role: "agent", text: reply }]);
          if (typeof window !== "undefined" && window.speechSynthesis && typeof SpeechSynthesisUtterance !== "undefined") {
            const u = new SpeechSynthesisUtterance(spokenReply);
            u.lang = replyLanguage;
            const persona = resolveVoicePersona(personaKey);
            if (persona) {
              u.rate = persona.rate;
              u.pitch = persona.pitch;
            }
            const v = pickIndianVoice(replyLanguage, persona?.preferredGender);
            if (v) u.voice = v;
            // TVOI-105: a male persona on a device with no male voice is spoken deeper.
            if (persona?.preferredGender === "male" && !(v?.name && MALE_VOICE_NAME.test(v.name))) u.pitch = 0.7;
            window.speechSynthesis.speak(u);
          }
        }
        if (body.followUpUrl) setFollowUpUrl(body.followUpUrl);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError" || controller.signal.aborted) return;
        setTurns((t) => [...t, { role: "agent", text: "Sorry, I could not reach the assistant. Please try again or use WhatsApp." }]);
      } finally {
        if (inFlightController.current === controller) {
          inFlightController.current = null;
          if (slowTimer.current) {
            clearTimeout(slowTimer.current);
            slowTimer.current = null;
          }
          setSlowLookup(false);
          setBusy(false);
        }
      }
    },
    [listingId, language, allowedLanguages, personaKey, interruptPlaybackAndPending],
  );

  const startListening = useCallback(() => {
    interruptPlaybackAndPending();
    const w = window as unknown as SpeechWindow;
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = language;
    rec.interimResults = false;
    rec.continuous = false;
    const GrammarListCtor = w.SpeechGrammarList ?? w.webkitSpeechGrammarList;
    const jsgf = buildJsgfVocabularyGrammar(vocabularyTerms);
    if (GrammarListCtor && jsgf) {
      try {
        const grammarList = new GrammarListCtor();
        grammarList.addFromString(jsgf, 1);
        rec.grammars = grammarList;
      } catch {
        /* graceful fallback when browser rejects SpeechGrammarList */
      }
    }
    rec.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript ?? "";
      void send(text.trim() ? text : UNCLEAR_TURN);
    };
    rec.onerror = (e) => {
      setListening(false); // mic denied: the text box below keeps working
      if (e?.error === "no-speech") void send(UNCLEAR_TURN);
    };
    rec.onend = () => setListening(false);
    recognition.current = rec;
    setListening(true);
    void startMediaRecordingIfEnabled();
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }, [send, language, vocabularyTerms, interruptPlaybackAndPending, startMediaRecordingIfEnabled]);

  const closeAndReset = useCallback(() => {
    stopMediaRecording(true);
    stopAudio();
    setOpen(false);
    setTurns([]);
    setFollowUpUrl(null);
    setShowRating(false);
    setRating(0);
    setRatingComment("");
    setRatingSubmitting(false);
    setRatingSubmitted(false);
    sessionId.current = newSessionId();
  }, [stopAudio, stopMediaRecording]);

  const hangUp = useCallback(() => {
    stopMediaRecording(true);
    stopAudio();
    if (turns.length > 0 && !showRating) {
      setShowRating(true);
      return;
    }
    closeAndReset();
  }, [stopAudio, stopMediaRecording, turns.length, showRating, closeAndReset]);

  const submitRating = useCallback(async () => {
    if (rating < 1 || rating > 5 || ratingSubmitting) return;
    setRatingSubmitting(true);
    try {
      await fetch(`${getApiBaseUrl()}/api/public/voice/rating`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({
          sessionId: sessionId.current,
          rating,
          comment: ratingComment.trim().slice(0, 300) || null,
        }),
      });
    } catch {
      /* fail-safe: never trap caller on rating error */
    } finally {
      setRatingSubmitting(false);
      setRatingSubmitted(true);
    }
  }, [rating, ratingComment, ratingSubmitting]);

  // GUEST-197: the support drawer (phones) opens this dialog through a window event; it advertises that the voice entry exists.
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return undefined;
    document.body.setAttribute(VOICE_ENABLED_BODY_ATTR, "true");
    const openFromDrawer = () => setOpen(true);
    window.addEventListener(OPEN_VOICE_EVENT, openFromDrawer);
    return () => {
      window.removeEventListener(OPEN_VOICE_EVENT, openFromDrawer);
      document.body.removeAttribute(VOICE_ENABLED_BODY_ATTR);
    };
  }, [enabled]);

  if (!enabled) return null;

  const speechSupported =
    typeof window !== "undefined" &&
    Boolean((window as unknown as SpeechWindow).SpeechRecognition ?? (window as unknown as SpeechWindow).webkitSpeechRecognition);

  return (
    <div data-testid="guest-voice-widget" style={{ position: "fixed", left: 16, bottom: "calc(var(--safe-area-bottom, env(safe-area-inset-bottom, 0px)) + var(--pp-sticky-bar-offset, 0px) + var(--atlas-cookie-bar-h, 0px) + 16px)", zIndex: 1000 }}>
      {!open && !hideLauncher && (
        <button
          type="button"
          className="atlas-voice-pill"
          aria-label={t('sweep.talkToUs')}
          title={t('sweep.talkToUs')}
          onClick={() => setOpen(true)}
          style={{ minHeight: 44, minWidth: 44, padding: "0 18px", borderRadius: 999, border: "none", background: "#0f172a", color: "#fff", fontWeight: 600, cursor: "pointer" }}
        >
          {t('sweep.talkToUs')}
        </button>
      )}
      {open && (
        <div role="dialog" aria-label={t('sweep.talkToUs')} style={{ width: "min(360px, calc(100vw - 32px))", background: "#fff", borderRadius: 16, boxShadow: "0 8px 30px rgba(0,0,0,.2)", padding: 16 }}>
          {showRating ? (
            <div data-testid="voice-csat-card">
              {ratingSubmitted ? (
                <div style={{ textAlign: "center", padding: "8px 0" }}>
                  <p style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 600, color: "#0f172a" }}>{t('sweep.thanksForYourFeedback')}</p>
                  <button type="button" data-testid="voice-csat-done" onClick={closeAndReset} style={{ minHeight: 40, padding: "0 16px", borderRadius: 10, border: "none", background: "#0f172a", color: "#fff", fontWeight: 600, cursor: "pointer" }}>
                    {t('common.close')}
                  </button>
                </div>
              ) : (
                <div>
                  <p style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 600, color: "#0f172a" }}>{t('sweep.howWasYourVoiceCall')}</p>
                  <div role="group" aria-label={t('sweep.callSatisfactionRating')} style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        data-testid={`voice-csat-star-${star}`}
                        aria-label={`${star} star${star === 1 ? "" : "s"}`}
                        aria-pressed={rating === star}
                        onClick={() => setRating(star)}
                        style={{
                          flex: 1,
                          minHeight: 40,
                          borderRadius: 10,
                          border: rating >= star ? "1px solid #f59e0b" : "1px solid #cbd5e1",
                          background: rating >= star ? "#fef3c7" : "#f8fafc",
                          color: rating >= star ? "#b45309" : "#64748b",
                          fontSize: 16,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {star}★
                      </button>
                    ))}
                  </div>
                  <textarea
                    aria-label={t('sweep.optionalCallFeedback')}
                    data-testid="voice-csat-comment"
                    maxLength={300}
                    rows={2}
                    placeholder={t('sweep.optionalCommentUpToCharacters')}
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    style={{ width: "100%", boxSizing: "border-box", padding: 8, borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13, marginBottom: 8 }}
                  />
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      data-testid="voice-csat-submit"
                      disabled={rating < 1 || ratingSubmitting}
                      onClick={() => void submitRating()}
                      style={{ flex: 1, minHeight: 40, borderRadius: 10, border: "none", background: rating >= 1 ? "#0f172a" : "#94a3b8", color: "#fff", fontWeight: 600, cursor: rating >= 1 ? "pointer" : "not-allowed" }}
                    >
                      {ratingSubmitting ? "Sending…" : "Submit rating"}
                    </button>
                    <button
                      type="button"
                      data-testid="voice-csat-skip"
                      onClick={closeAndReset}
                      style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, border: "1px solid #cbd5e1", background: "#fff", color: "#475569", cursor: "pointer" }}
                    >
                      {t('selfCheckIn.skip')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
          <div role="group" aria-label={t('sweep.voiceLanguage')} data-testid="voice-language-picker" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
            {allowedLanguages.map((opt) => {
              const active = language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  data-testid={`voice-lang-${opt.code}`}
                  aria-pressed={active}
                  onClick={() => setLanguage(opt.code)}
                  style={{
                    flex: 1,
                    minHeight: 36,
                    borderRadius: 999,
                    border: active ? "1px solid #0f172a" : "1px solid #cbd5e1",
                    background: active ? "#0f172a" : "#f8fafc",
                    color: active ? "#fff" : "#334155",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p style={{ margin: "0 0 8px", fontSize: 13, color: "#475569" }}>{VOICE_DISCLOSURE}</p>
          <div aria-live="polite" style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
            {turns.map((t, i) => (
              <div key={i} data-testid={`voice-turn-${t.role}`} style={{ alignSelf: t.role === "guest" ? "flex-end" : "flex-start", background: t.role === "guest" ? "#e0f2fe" : "#f1f5f9", borderRadius: 12, padding: "6px 10px", fontSize: 14 }}>
                {t.text}
              </div>
            ))}
            {slowLookup && (
              <div data-testid="voice-slow-indicator" style={{ alignSelf: "flex-start", fontSize: 12, color: "#64748b", fontStyle: "italic" }}>
                {t('sweep.checkingLiveAvailability')}
              </div>
            )}
          </div>
          {followUpUrl && (
            <a
              data-testid="voice-follow-up"
              href={followUpUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: "block", marginTop: 8, minHeight: 44, lineHeight: "44px", textAlign: "center", borderRadius: 10, background: "#16a34a", color: "#fff", fontWeight: 600, textDecoration: "none" }}
            >
              {/wa\.me|whatsapp/i.test(followUpUrl) ? "Send link on WhatsApp" : "Continue to pre-filled checkout"}
            </a>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
            style={{ display: "flex", gap: 6, marginTop: 8 }}
          >
            <input
              aria-label={t('sweep.typeYourQuestion')}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={busy}
              style={{ flex: 1, minHeight: 44, padding: "0 10px", borderRadius: 10, border: "1px solid #cbd5e1" }}
            />
            <button type="submit" disabled={busy || !draft.trim()} style={{ minHeight: 44, padding: "0 14px" }}>
              {t('sweep.send')}
            </button>
          </form>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            {speechSupported && (
              <button type="button" data-testid="voice-mic" onClick={startListening} disabled={listening} style={{ minHeight: 44, flex: 1 }}>
                {listening ? "Listening…" : "Speak"}
              </button>
            )}
            <button type="button" data-testid="voice-hangup" onClick={hangUp} style={{ minHeight: 44, flex: 1, background: "#dc2626", color: "#fff", border: "none", borderRadius: 10 }}>
              {t('sweep.endCall')}
            </button>
          </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
