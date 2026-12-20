import { useEffect, useRef, useState } from 'react';
import { Calendar, Mic, Send } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { SUPPORT_DRAWER_COPY } from '@/config/supportDrawerCopy';
import { useTranslation } from '@/hooks/useTranslation';
import { clampMin, toEditableInt } from '@/utils/numericInput';

type ChatReply = {
  reply?: unknown;
  source?: unknown;
  hostPhone?: unknown;
  whatsappUrl?: unknown;
  needsDatePicker?: unknown;
  sessionId?: unknown;
};
type ChatMessage = { question: string; reply: string; source: 'faq' | 'ai' | 'live_quote' | 'fallback'; whatsappUrl?: string };

// ASK-017: the API only ever sends a digits-only https://wa.me/ link; anything else is ignored (no button).
const WHATSAPP_URL_PATTERN = /^https:\/\/wa\.me\/\d{6,15}(\?text=\S*)?$/;
const safeWhatsappUrl = (value: unknown): string | undefined =>
  typeof value === 'string' && WHATSAPP_URL_PATTERN.test(value) ? value : undefined;

const sourceLabel = (source: ChatMessage['source']) => {
  if (source === 'faq') return SUPPORT_DRAWER_COPY.assistant.faqSource;
  if (source === 'live_quote') return SUPPORT_DRAWER_COPY.assistant.aiSource;
  if (source === 'ai') return SUPPORT_DRAWER_COPY.assistant.aiSource;
  return SUPPORT_DRAWER_COPY.assistant.fallbackSource;
};

function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return `web${Date.now().toString(36)}`;
}

const AtlasChat = ({ listingId, onBack }: { listingId?: string | null; onBack: () => void }) => {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  // AGT-1144: Interactive inline date-picker & guest-count selector card inside SupportWidget
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickerCheckIn, setPickerCheckIn] = useState('');
  const [pickerCheckOut, setPickerCheckOut] = useState('');
  const [pickerGuests, setPickerGuests] = useState<number | ''>(2);
  // AGT-1148: Cross-channel webchat-to-WhatsApp handoff via short-lived tenant-scoped web_ref token
  const [sessionId] = useState<string>(createSessionId);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffUrl, setHandoffUrl] = useState<string | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);

  const inFlight = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  const speechRef = useRef<SpeechRecognition | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => {
    requestRef.current?.abort();
    const recognition = speechRef.current;
    speechRef.current = null;
    recognition?.stop();
  }, []);
  useEffect(() => {
    if (!sending) inputRef.current?.focus();
  }, [sending]);
  useEffect(() => {
    if (transcriptRef.current) transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
  }, [messages]);

  const parsedListingId = () => {
    const parsedId = listingId && /^\d+$/.test(listingId) ? Number(listingId) : null;
    return parsedId !== null && Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : null;
  };

  const send = async (
    spoken?: string,
    structuredDates?: { checkInDate: string; checkOutDate: string; guestCount: number },
  ) => {
    const question = (spoken ?? input).trim();
    if (!question || inFlight.current) return;
    if (question.length > 2000) {
      setError(SUPPORT_DRAWER_COPY.assistant.tooLong);
      return;
    }
    inFlight.current = true;
    const recognition = speechRef.current;
    speechRef.current = null;
    recognition?.stop();
    setListening(false);
    const controller = new AbortController();
    requestRef.current = controller;
    setSending(true);
    setError(null);
    try {
      const numericId = parsedListingId();
      const response = await fetch(buildApiUrl('/api/public/chat'), {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', ...getApiHeaders() },
        body: JSON.stringify({
          listingId: numericId,
          message: question,
          ...(structuredDates
            ? {
                sessionId,
                checkInDate: structuredDates.checkInDate,
                checkOutDate: structuredDates.checkOutDate,
                guestCount: structuredDates.guestCount,
              }
            : {}),
        }),
      });
      if (!response.ok) throw new Error('request failed');
      const data = await response.json() as ChatReply;
      if (controller.signal.aborted) return;
      if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('empty reply');
      const source: ChatMessage['source'] =
        data.source === 'faq' || data.source === 'ai' || data.source === 'live_quote' ? data.source : 'fallback';
      const whatsappUrl = source === 'fallback' || source === 'live_quote' ? safeWhatsappUrl(data.whatsappUrl) : undefined;
      setMessages((previous) => [...previous, { question, reply: data.reply as string, source, whatsappUrl }]);
      if (data.needsDatePicker === true) {
        setShowDatePicker(true);
      } else if (structuredDates) {
        setShowDatePicker(false);
      }
      setInput((current) => current.trim() === question ? '' : current);
    } catch {
      if (controller.signal.aborted) return;
      setError(SUPPORT_DRAWER_COPY.assistant.error);
      setInput((current) => current || question);
    } finally {
      inFlight.current = false;
      if (requestRef.current === controller) requestRef.current = null;
      if (!controller.signal.aborted) setSending(false);
    }
  };

  const handleDatePickerSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!pickerCheckIn || !pickerCheckOut || pickerCheckOut <= pickerCheckIn) return;
    const guestCount = Math.min(20, clampMin(pickerGuests, 1));
    const summaryText = `${pickerCheckIn} - ${pickerCheckOut} (${guestCount})`;
    void send(summaryText, {
      checkInDate: pickerCheckIn,
      checkOutDate: pickerCheckOut,
      guestCount,
    });
  };

  const handleWhatsappHandoff = async () => {
    if (handoffBusy) return;
    setHandoffBusy(true);
    setHandoffError(null);
    try {
      const lastSummary = messages
        .slice(-3)
        .map((m) => m.question)
        .join(' | ')
        .slice(0, 300);
      const res = await fetch(buildApiUrl('/api/public/chat/whatsapp-handoff'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...getApiHeaders() },
        body: JSON.stringify({
          sessionId,
          listingId: parsedListingId(),
          checkInDate: pickerCheckIn || undefined,
          checkOutDate: pickerCheckOut || undefined,
          guestCount: pickerCheckIn && pickerCheckOut ? Math.min(20, clampMin(pickerGuests, 1)) : undefined,
          summary: lastSummary || undefined,
        }),
      });
      if (!res.ok) {
        setHandoffError(t('w4d3.chatWhatsappError'));
        return;
      }
      const data = (await res.json().catch(() => null)) as { whatsappUrl?: unknown } | null;
      const safe = safeWhatsappUrl(data?.whatsappUrl);
      if (!safe) {
        setHandoffError(t('w4d3.chatWhatsappError'));
        return;
      }
      setHandoffUrl(safe);
    } catch {
      setHandoffError(t('w4d3.chatWhatsappError'));
    } finally {
      setHandoffBusy(false);
    }
  };

  const startSpeechToText = () => {
    if (inFlight.current) return;
    if (speechRef.current) {
      const recognition = speechRef.current;
      speechRef.current = null;
      recognition.stop();
      setListening(false);
      return;
    }
    const recognitionConstructor = (window as Window & { SpeechRecognition?: typeof window.SpeechRecognition; webkitSpeechRecognition?: typeof window.SpeechRecognition }).SpeechRecognition ||
      (window as Window & { webkitSpeechRecognition?: typeof window.SpeechRecognition }).webkitSpeechRecognition;
    if (!recognitionConstructor) {
      setError(SUPPORT_DRAWER_COPY.assistant.voiceUnavailable);
      return;
    }
    const recognition = new recognitionConstructor();
    speechRef.current = recognition;
    recognition.lang = 'en-IN';
    recognition.onstart = () => {
      if (speechRef.current === recognition) setListening(true);
    };
    recognition.onend = () => {
      if (speechRef.current !== recognition) return;
      speechRef.current = null;
      setListening(false);
    };
    recognition.onerror = () => {
      if (speechRef.current !== recognition) return;
      speechRef.current = null;
      setListening(false);
      setError(SUPPORT_DRAWER_COPY.assistant.voiceUnavailable);
    };
    recognition.onresult = (event: SpeechRecognitionEvent) => {
      if (inFlight.current || speechRef.current !== recognition) return;
      const transcript = event.results[0]?.[0]?.transcript?.slice(0, 2000) ?? '';
      setInput(transcript);
    };
    try {
      recognition.start();
    } catch {
      speechRef.current = null;
      setListening(false);
      setError(SUPPORT_DRAWER_COPY.assistant.voiceUnavailable);
    }
  };

  return (
    <section className="flex min-h-0 flex-col gap-3 px-4 pb-4" aria-label={SUPPORT_DRAWER_COPY.assistant.entryLabel}>
      <div className="flex items-center justify-between gap-3 border-b border-border-subtle py-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">{SUPPORT_DRAWER_COPY.assistant.entryLabel}</h2>
          <p className="text-xs text-text-muted">{SUPPORT_DRAWER_COPY.assistant.disclosure}</p>
        </div>
        <button type="button" onClick={onBack} className="min-h-11 shrink-0 rounded-lg px-2 py-2 text-xs font-semibold text-cta-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-cta-primary">
          {SUPPORT_DRAWER_COPY.assistant.backLabel}
        </button>
      </div>
      <div ref={transcriptRef} role="log" aria-label={t('sweep.stayAssistantAnswers')} className="max-h-[min(40vh,320px)] space-y-3 overflow-y-auto" aria-live="polite">
        {messages.map((message, index) => (
          <div key={index} className="rounded-xl border border-border-subtle bg-bg-muted p-3 text-sm">
            <p className="mb-2 font-medium text-text-primary">{message.question}</p>
            <p className="mb-1 text-[11px] font-semibold text-text-muted">{sourceLabel(message.source)}</p>
            <div className="break-words text-text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
              <ReactMarkdown allowedElements={['p', 'strong', 'em', 'ul', 'ol', 'li', 'a', 'code', 'br']} unwrapDisallowed components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" /> }}>{message.reply}</ReactMarkdown>
            </div>
            {message.whatsappUrl && (
              <a
                href={message.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex min-h-11 items-center justify-center rounded-lg bg-cta-primary px-4 py-2 text-sm font-semibold text-[var(--text-on-cta)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-cta-primary"
              >
                {SUPPORT_DRAWER_COPY.assistant.whatsappHostCta}
              </a>
            )}
          </div>
        ))}
      </div>

      {/* AGT-1144 & AGT-1148 quick actions: inline date picker + WhatsApp handoff */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setShowDatePicker((prev) => !prev)}
          data-testid="chat-pick-dates-toggle"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary hover:border-brand-primary"
        >
          <Calendar size={14} aria-hidden="true" />
          <span>{t('w4d3.chatPickDates')}</span>
        </button>
        <button
          type="button"
          disabled={handoffBusy}
          onClick={() => void handleWhatsappHandoff()}
          data-testid="chat-continue-whatsapp-btn"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60"
        >
          {handoffBusy ? t('w4d3.chatWhatsappLoading') : t('w4d3.chatContinueWhatsapp')}
        </button>
      </div>

      {handoffUrl && (
        <a
          href={handoffUrl}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="chat-whatsapp-handoff-link"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          {t('w4d3.chatContinueWhatsapp')}
        </a>
      )}
      {handoffError && (
        <p role="alert" data-testid="chat-whatsapp-handoff-error" className="text-xs text-[var(--support-error)]">
          {handoffError}
        </p>
      )}

      {showDatePicker && (
        <form
          onSubmit={handleDatePickerSubmit}
          data-testid="chat-inline-date-picker"
          className="space-y-2.5 rounded-xl border border-border-subtle bg-bg-muted p-3 text-xs"
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor="chat-picker-checkin" className="mb-1 block font-medium text-text-primary">
                {t('w4d3.chatCheckIn')}
              </label>
              <input
                id="chat-picker-checkin"
                data-testid="chat-picker-checkin"
                type="date"
                value={pickerCheckIn}
                onChange={(e) => setPickerCheckIn(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-xs text-text-primary"
              />
            </div>
            <div>
              <label htmlFor="chat-picker-checkout" className="mb-1 block font-medium text-text-primary">
                {t('w4d3.chatCheckOut')}
              </label>
              <input
                id="chat-picker-checkout"
                data-testid="chat-picker-checkout"
                type="date"
                value={pickerCheckOut}
                min={pickerCheckIn || undefined}
                onChange={(e) => setPickerCheckOut(e.target.value)}
                className="min-h-[40px] w-full rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-xs text-text-primary"
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="chat-picker-guests" className="font-medium text-text-primary">
              {t('w4d3.chatGuests')}
            </label>
            <input
              id="chat-picker-guests"
              data-testid="chat-picker-guests"
              type="number"
              min={1}
              max={20}
              value={pickerGuests}
              onChange={(e) => setPickerGuests(toEditableInt(e.target.value))}
              onBlur={() => setPickerGuests((prev) => Math.min(20, clampMin(prev, 1)))}
              className="min-h-[40px] w-20 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1 text-right text-xs text-text-primary"
            />
          </div>
          <button
            type="submit"
            disabled={sending || !pickerCheckIn || !pickerCheckOut || pickerCheckOut <= pickerCheckIn}
            data-testid="chat-picker-submit"
            className="min-h-[44px] w-full rounded-lg bg-cta-primary px-3 py-2 text-xs font-semibold text-[var(--text-on-cta)] disabled:opacity-50"
          >
            {t('w4d3.chatCheckAvailability')}
          </button>
        </form>
      )}

      {error && <p role="alert" className="text-sm text-[var(--support-error)]">{error}</p>}
      <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <input
          ref={inputRef}
          aria-label={t('sweep.askTheStayAssistant')}
          value={input}
          disabled={sending}
          maxLength={2000}
          onChange={(event) => setInput(event.target.value)}
          placeholder={SUPPORT_DRAWER_COPY.assistant.inputPlaceholder}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent-primary"
        />
        <button type="button" onClick={startSpeechToText} disabled={sending} aria-label={t('sweep.startVoiceInput')} aria-pressed={listening} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg text-text-muted disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cta-primary">
          <Mic size={18} aria-hidden="true" />
        </button>
        <button type="submit" aria-label={t('contactUs.sendMessage')} disabled={!input.trim() || sending} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-cta-primary text-[var(--text-on-cta)] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cta-primary">
          <Send size={18} aria-hidden="true" />
        </button>
      </form>
      {listening && <p role="status" className="text-xs text-text-muted">{t('sweep.listeningSelectTheMicrophoneToStop')}</p>}
      {sending && <p role="status" className="text-xs text-text-muted">{t('sweep.gettingAnAnswer')}</p>}
      <p className="text-[11px] text-text-muted">{SUPPORT_DRAWER_COPY.assistant.humanHelp}</p>
    </section>
  );
};

export default AtlasChat;
