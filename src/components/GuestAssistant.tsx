/**
 * TASK-1728: Guest Assistant FAQ widget v2 (closes TASK-1465)
 * Floating button bottom-left of listing detail page.
 * Renders listing-specific FAQ from GET /listings/{id}/faq with keyword search.
 * OMNI-083: every listing also has "Message the host" (POST /api/public/chat), and a visitor who
 * has written before sees the thread, host replies included, when they come back on this browser.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, HelpCircle, MessageCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { messageFromApiResponse } from '../utils/serverErrorFromResponse';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useBookingContentVisible } from '../hooks/useBookingContentVisible';
import { LISTING_FAQ_BODY_ATTR, OPEN_LISTING_FAQ_EVENT } from './property/propertyHelpEvents';

interface FaqEntry {
  q: string;
  a: string;
}

interface WebsiteChatMessage {
  id: number;
  direction: string;
  senderName?: string | null;
  body: string;
  sentAtUtc: string;
}

const CHAT_URL_SPLIT_REGEX = /(https?:\/\/[^\s]+)/g;

function renderChatBodyWithLinks(text: string) {
  const parts = text.split(CHAT_URL_SPLIT_REGEX);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => {
    if (/^https?:\/\//i.test(part)) {
      const cleaned = part.replace(/[.,;!?]+$/, '');
      const trailing = part.slice(cleaned.length);
      return (
        <span key={idx}>
          <a
            href={cleaned}
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-cta-primary underline break-all"
            data-testid="webchat-booking-link"
          >
            {cleaned}
          </a>
          {trailing}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

const sessionStorageKey = (listingId: string | number | null) => `atlas_webchat_session_${listingId}`;

/** A chat kept on this device (localStorage) is forgotten after this long. */
const KEEP_ON_DEVICE_DAYS = 14;
const KEEP_ON_DEVICE_MS = KEEP_ON_DEVICE_DAYS * 24 * 60 * 60 * 1000;

interface StoredWebsiteChat {
  id: string;
  /** When it was first kept on this device (ms). The 14 days count from here. */
  savedAt: number;
}

function readKeptChat(key: string): StoredWebsiteChat | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredWebsiteChat>;
      const age = typeof parsed.savedAt === 'number' ? Date.now() - parsed.savedAt : -1;
      if (typeof parsed.id === 'string' && parsed.id.trim() && age >= 0 && age < KEEP_ON_DEVICE_MS) {
        return { id: parsed.id.trim(), savedAt: parsed.savedAt as number };
      }
    } catch {
      // Not ours: dropped below.
    }
    window.localStorage.removeItem(key);
  } catch {
    // Storage blocked.
  }
  return null;
}

/**
 * The chat this browser has started for the listing. By default it lives in sessionStorage (this tab, gone when it
 * closes). Only when the visitor ticked "keep this chat on this device" is it in localStorage, for 14 days.
 */
function readWebsiteSession(listingId: string | number | null): { id: string; keep: boolean } | null {
  const key = sessionStorageKey(listingId);
  try {
    const id = window.sessionStorage.getItem(key)?.trim();
    if (id) return { id, keep: false };
  } catch {
    // Storage blocked.
  }
  const kept = readKeptChat(key);
  return kept ? { id: kept.id, keep: true } : null;
}

function storeWebsiteSession(listingId: string | number | null, id: string, keep: boolean): void {
  const key = sessionStorageKey(listingId);
  try {
    if (keep) {
      const before = readKeptChat(key);
      const record: StoredWebsiteChat = { id, savedAt: before?.id === id ? before.savedAt : Date.now() };
      window.localStorage.setItem(key, JSON.stringify(record));
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, id);
      window.localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: the chat still works until the page is closed.
  }
}

function clearWebsiteSession(listingId: string | number | null): void {
  const key = sessionStorageKey(listingId);
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Storage blocked.
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage blocked.
  }
}

/** Whoever holds this id can read the chat, so it must not be guessable. */
function newWebsiteSessionId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // Browsers without randomUUID (older iOS).
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

interface GuestAssistantProps {
  /** Numeric listing ID — widget is suppressed when null/NaN. */
  listingId: string | number | null;
  /** TASK-10298986: Optional tenant identifier / slug to scope FAQ request in marketplace context */
  tenantSlug?: string | null;
  /** TASK-10298986: Optional target tenant ID */
  tenantId?: string | number | null;
}

/**
 * GuestAssistant — FAQ panel for listing-specific questions.
 * Positioned bottom-left to avoid conflict with SupportWidget (bottom-right).
 * Keyed on the listing: another listing is another chat, so nothing from the previous one carries over.
 */
export default function GuestAssistant(props: GuestAssistantProps) {
  return <ListingAssistant key={String(props.listingId)} {...props} />;
}

function ListingAssistant({ listingId, tenantSlug, tenantId }: GuestAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const bookingContentVisible = useBookingContentVisible();
  const [faqs, setFaqs] = useState<FaqEntry[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetchErrorMessage, setFetchErrorMessage] = useState<string | null>(null);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  /** What the visitor typed as a message; null = nothing typed yet, so a search with no match is offered. */
  const [draft, setDraft] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [stored] = useState(() => readWebsiteSession(listingId));
  const [sessionId, setSessionId] = useState<string | null>(stored?.id ?? null);
  /** "Keep this chat on this device": off unless the visitor ticks it (or a kept chat was found). */
  const [keepOnDevice, setKeepOnDevice] = useState<boolean>(stored?.keep ?? false);
  // Answers that arrive after "Start a new chat" belong to the old chat and are dropped.
  const sessionIdRef = useRef<string | null>(stored?.id ?? null);
  const chatEpochRef = useRef(0);
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [chatMessages, setChatMessages] = useState<WebsiteChatMessage[]>([]);
  const [retentionNote, setRetentionNote] = useState<string>(
    'Your chat messages and contact details are kept for up to 90 days so the host can reply.',
  );
  const inputRef = useRef<HTMLInputElement>(null);

  // TASK-4439: focus trap + focus return (WCAG 2.4.3 / 2.1.2).
  // The floating trigger unmounts while the panel is open, so the trap's own
  // focus-return can't find it — we re-focus the remounted trigger ourselves.
  const panelRef = useFocusTrap<HTMLDivElement>(isOpen);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef.current?.focus();
    }
  }, [isOpen]);

  // Fetch FAQ entries when listing ID is known
  // TASK-10298986 / GUEST-132: In marketplace mode, pass effective tenantSlug via X-Tenant-Slug
  // and target tenantId via ?tenantId= query param (avoiding the redundant X-Tenant-Id custom header
  // which triggers unnecessary CORS preflight failures).
  useEffect(() => {
    if (!listingId || isNaN(Number(listingId))) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setFetchErrorMessage(null);

    const urlTenant = typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('tenant')?.trim()
      : null;
    const effectiveTenant = tenantSlug || urlTenant || null;

    const queryParams = new URLSearchParams();
    if (tenantId != null && !isNaN(Number(tenantId))) {
      queryParams.set('tenantId', String(tenantId));
    }
    const querySuffix = queryParams.toString() ? `?${queryParams.toString()}` : '';
    const url = buildApiUrl(`/api/public/listings/${Number(listingId)}/faq${querySuffix}`);

    const headers: Record<string, string> = {
      ...getApiHeaders(effectiveTenant),
    };

    fetch(url, { headers, signal: controller.signal })
      .then(async (r) => {
        if (r.status === 404) {
          // Gracefully treat 404 in marketplace or unconfigured listing as empty FAQ
          return [];
        }
        if (!r.ok) throw new Error(await messageFromApiResponse(r));
        return r.json() as Promise<unknown>;
      })
      .then((data: unknown) => {
        if (!controller.signal.aborted) {
          setFaqs(Array.isArray(data) ? (data as FaqEntry[]) : []);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const is404 = err instanceof Error && err.message.includes('404');
        const isNetworkError = err instanceof TypeError;
        setFaqs([]);
        if (!is404 && !isNetworkError) {
          setFetchErrorMessage("We couldn't load answers right now. Please try again in a moment.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [listingId, tenantSlug, tenantId]);

  // Reset UI state when panel opens/closes
  useEffect(() => {
    if (isOpen) {
      // Defer focus so the CSS transition doesn't fight with focus
      const t = window.setTimeout(() => inputRef.current?.focus(), 150);
      return () => window.clearTimeout(t);
    } else {
      setQuery('');
      setExpandedIdx(null);
      setSendError(null);
    }
    return undefined;
  }, [isOpen]);

  const fetchSessionMessages = useCallback(async (sid: string) => {
    if (!sid) return;
    try {
      const urlTenant = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('tenant')?.trim()
        : null;
      const effectiveTenant = tenantSlug || urlTenant || null;
      const queryParams = new URLSearchParams();
      if (tenantId != null && !isNaN(Number(tenantId))) {
        queryParams.set('tenantId', String(tenantId));
      }
      const suffix = queryParams.toString() ? `?${queryParams.toString()}` : '';
      const url = buildApiUrl(`/api/public/chat/session/${encodeURIComponent(sid)}${suffix}`);
      const res = await fetch(url, { headers: getApiHeaders(effectiveTenant) });
      if (!res.ok || sessionIdRef.current !== sid) return;
      const data = await res.json() as {
        messages?: WebsiteChatMessage[];
        retentionNote?: string;
      };
      // An empty answer never wipes what is already on screen.
      if (Array.isArray(data.messages) && data.messages.length > 0) {
        setChatMessages(data.messages);
      }
      if (data.retentionNote) {
        setRetentionNote(data.retentionNote);
      }
    } catch {
      // Non-blocking poll
    }
  }, [tenantSlug, tenantId]);

  useEffect(() => {
    if (!isOpen || !sessionId) return undefined;
    void fetchSessionMessages(sessionId);
    const timer = window.setInterval(() => {
      void fetchSessionMessages(sessionId);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isOpen, sessionId, fetchSessionMessages]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return faqs;
    return faqs.filter(
      (e) => e.q.toLowerCase().includes(q) || e.a.toLowerCase().includes(q),
    );
  }, [faqs, query]);

  const messageText = draft ?? (query.trim() && filtered.length === 0 ? query : '');

  const handleSend = useCallback(async () => {
    const trimmed = messageText.trim();
    if (!trimmed) return;
    setSending(true);
    setSendError(null);
    try {
      const urlTenant = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('tenant')?.trim()
        : null;
      const effectiveTenant = tenantSlug || urlTenant || null;
      const url = buildApiUrl('/api/public/chat');
      // Kept before the call: if only the reply is lost, the message is still found next time.
      const epoch = chatEpochRef.current;
      const sid = sessionIdRef.current ?? newWebsiteSessionId();
      sessionIdRef.current = sid;
      storeWebsiteSession(listingId, sid, keepOnDevice);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          ...getApiHeaders(effectiveTenant),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: trimmed,
          listingId: Number(listingId),
          sessionId: sid,
          ...(visitorName.trim() ? { visitorName: visitorName.trim() } : {}),
          ...(visitorPhone.trim() ? { visitorPhone: visitorPhone.trim() } : {}),
          ...(visitorEmail.trim() ? { visitorEmail: visitorEmail.trim() } : {}),
          ...(tenantId != null && !isNaN(Number(tenantId)) ? { tenantId: Number(tenantId) } : {}),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as {
        reply?: string;
        sessionId?: string;
        retentionNote?: string;
      };
      const replyText = data.reply ?? 'No answer available. Please contact the host directly.';
      // "Start a new chat" was pressed while this was on its way: nothing of it comes back.
      if (chatEpochRef.current !== epoch) return;
      const effectiveSid = data.sessionId || sid;
      sessionIdRef.current = effectiveSid;
      storeWebsiteSession(listingId, effectiveSid, keepOnDevice);
      if (data.retentionNote) setRetentionNote(data.retentionNote);
      setSessionId(effectiveSid);
      setDraft('');
      setChatMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          direction: 'inbound',
          senderName: visitorName.trim() || 'You',
          body: trimmed,
          sentAtUtc: new Date().toISOString(),
        },
        {
          id: Date.now() + 1,
          direction: 'outbound',
          senderName: 'Assistant',
          body: replyText,
          sentAtUtc: new Date().toISOString(),
        },
      ]);
      // A new id is fetched by the polling effect; an unchanged one needs asking again.
      if (effectiveSid === sessionId) void fetchSessionMessages(effectiveSid);
    } catch {
      setSendError('Your message could not be sent. Please try again, or contact the host directly.');
    } finally {
      setSending(false);
    }
  }, [messageText, listingId, tenantSlug, tenantId, sessionId, keepOnDevice, visitorName, visitorPhone, visitorEmail, fetchSessionMessages]);

  const handleKeepChange = useCallback((keep: boolean) => {
    setKeepOnDevice(keep);
    if (sessionIdRef.current) storeWebsiteSession(listingId, sessionIdRef.current, keep);
  }, [listingId]);

  /** "Not you?": forgets this chat on this device, and everything typed, so the next chat is a fresh one. */
  const handleStartNewChat = useCallback(() => {
    chatEpochRef.current += 1;
    clearWebsiteSession(listingId);
    sessionIdRef.current = null;
    setSessionId(null);
    setKeepOnDevice(false);
    setChatMessages([]);
    setVisitorName('');
    setVisitorPhone('');
    setVisitorEmail('');
    setDraft(null);
    setSendError(null);
    setSending(false);
  }, [listingId]);

  const handleToggle = useCallback((idx: number) => {
    setExpandedIdx((prev) => (prev === idx ? null : idx));
  }, []);

  // A new search offers itself as the message again once the last one has been sent.
  useEffect(() => {
    setDraft((d) => (d === '' ? null : d));
  }, [query]);

  // The phone sticky bar hides this floating trigger; its Chat chooser offers the panel instead
  // (on every listing) and opens it through OPEN_LISTING_FAQ_EVENT.
  const hasListing = !!listingId && !isNaN(Number(listingId));
  useEffect(() => {
    if (!hasListing) return undefined;
    document.body.setAttribute(LISTING_FAQ_BODY_ATTR, 'true');
    return () => document.body.removeAttribute(LISTING_FAQ_BODY_ATTR);
  }, [hasListing]);
  useEffect(() => {
    if (!hasListing) return undefined;
    const openFromChooser = () => setIsOpen(true);
    window.addEventListener(OPEN_LISTING_FAQ_EVENT, openFromChooser);
    return () => window.removeEventListener(OPEN_LISTING_FAQ_EVENT, openFromChooser);
  }, [hasListing]);

  // Don't render if no valid listing
  if (!hasListing) return null;

  const hasFaqs = faqs.length > 0;
  const TriggerIcon = hasFaqs ? HelpCircle : MessageCircle;

  return (
    <>
      {/* Floating trigger — bottom-left to avoid collision with SupportWidget (bottom-right) */}
      {!isOpen && !bookingContentVisible && (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setIsOpen(true)}
          data-testid="guest-faq-trigger"
          aria-label={hasFaqs ? 'FAQs — View frequently asked questions' : 'Message host'}
          className={[
            'fixed left-4 z-[var(--z-floating)]',
            // On mobile clear the reserve bar (~56 px); on md+ use standard 20 px gap
            'bottom-[4.5rem] md:bottom-5',
            'inline-flex items-center gap-2 rounded-full',
            'border border-border-subtle bg-bg-surface px-3.5 py-2.5',
            'text-sm font-semibold text-text-primary',
            'shadow-level3 ring-1 ring-border-subtle',
            'transition hover:-translate-y-0.5 hover:shadow-level4',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-primary',
          ].join(' ')}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--cta-primary)_12%,transparent)] text-accent-primary">
            <TriggerIcon size={16} aria-hidden="true" />
          </span>
          <span className="hidden sm:block">{hasFaqs ? 'FAQs' : 'Message host'}</span>
        </button>
      )}

      {/* FAQ Drawer */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            role="presentation"
            className="fixed inset-0 bg-black/30 z-[calc(var(--z-modal)+1)]"
            onClick={() => setIsOpen(false)}
          />

          {/* Panel — full-width sheet on mobile, card on md+ */}
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={hasFaqs ? 'Listing FAQ' : 'Message the host'}
            className={[
              'fixed bottom-0 left-0 right-0 z-[calc(var(--z-modal)+2)]',
              'flex flex-col bg-bg-surface',
              'rounded-t-2xl shadow-level4',
              'max-h-[75vh]',
              'md:left-auto md:right-4 md:bottom-4 md:w-96',
              'md:rounded-2xl md:max-h-[60vh]',
            ].join(' ')}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 border-b border-border-subtle">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-text-primary leading-tight">
                  {hasFaqs ? 'Questions & Answers' : 'Message the host'}
                </h2>
                {!loading && hasFaqs && (
                  <p className="text-xs text-text-muted mt-0.5">
                    {`${faqs.length} FAQ${faqs.length !== 1 ? 's' : ''} for this listing`}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="flex-shrink-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-text-muted hover:bg-bg-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-cta-primary"
                onClick={() => setIsOpen(false)}
                aria-label={hasFaqs ? 'Close FAQ panel' : 'Close message panel'}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            {/* Search bar */}
            {faqs.length > 0 && (
              <div className="px-4 py-2.5 border-b border-border-subtle">
                <input
                  ref={inputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search questions…"
                  aria-label="Search FAQs"
                  className={[
                    'w-full rounded-lg border border-border-subtle',
                    'bg-bg-subtle px-3 py-2 text-sm text-text-primary',
                    'placeholder:text-text-muted',
                    'focus:outline-none focus:ring-2 focus:ring-cta-primary',
                  ].join(' ')}
                />
              </div>
            )}

            {/* FAQ list */}
            <div className="overflow-y-auto flex-1 px-4 py-3 space-y-2">
              {loading && (
                <div className="flex items-center justify-center py-10">
                  <div
                    aria-label="Loading FAQs"
                    role="status"
                    className="h-6 w-6 rounded-full border-2 border-border-subtle border-t-cta-primary animate-spin"
                  />
                </div>
              )}

              {fetchErrorMessage && !loading && (
                <p className="py-8 text-center text-sm text-text-muted">{fetchErrorMessage}</p>
              )}

              {!loading && !fetchErrorMessage && hasFaqs && filtered.length === 0 && (
                <p className="py-4 text-center text-sm text-text-muted">No matching FAQ found.</p>
              )}

              {!loading &&
                !fetchErrorMessage &&
                filtered.map((entry, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-border-subtle overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggle(i)}
                      aria-expanded={expandedIdx === i}
                      className="flex w-full items-start justify-between gap-3 px-3.5 py-3 text-left text-sm font-medium text-text-primary hover:bg-bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cta-primary"
                    >
                      <span className="flex-1 leading-snug">{entry.q}</span>
                      {expandedIdx === i ? (
                        <ChevronUp
                          size={14}
                          className="mt-0.5 flex-shrink-0 text-text-muted"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          size={14}
                          className="mt-0.5 flex-shrink-0 text-text-muted"
                          aria-hidden="true"
                        />
                      )}
                    </button>

                    {expandedIdx === i && (
                      <div className="px-3.5 pb-3 pt-2.5 text-sm text-text-secondary leading-relaxed border-t border-border-subtle bg-bg-subtle">
                        {entry.a}
                      </div>
                    )}
                  </div>
                ))}

              <section aria-label="Message the host" className="space-y-2 pt-2" data-testid="webchat-message-host">
                {hasFaqs && <h3 className="text-sm font-semibold text-text-primary">Message the host</h3>}
                {chatMessages.length > 0 && (
                  <div className="space-y-2" data-testid="webchat-thread-messages">
                    {chatMessages.map((msg) => (
                      <div
                        key={`${msg.id}-${msg.sentAtUtc}`}
                        data-testid={`webchat-msg-${msg.direction}`}
                        className="rounded-xl border border-border-subtle bg-bg-subtle p-2.5 text-sm text-text-secondary"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted mb-0.5">
                          {msg.direction === 'inbound' ? (msg.senderName || 'You') : (msg.senderName || 'Host / Assistant')}
                        </p>
                        <p className="break-words">{renderChatBodyWithLinks(msg.body)}</p>
                      </div>
                    ))}
                  </div>
                )}
                {(sessionId || chatMessages.length > 0 || visitorName || visitorPhone || visitorEmail) && (
                  <button
                    type="button"
                    onClick={handleStartNewChat}
                    data-testid="webchat-new-chat-btn"
                    className="inline-flex min-h-11 items-center text-sm font-semibold text-cta-primary underline"
                  >
                    Not you? Start a new chat
                  </button>
                )}
                <textarea
                  value={messageText}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder="Write your message…"
                  aria-label="Your message"
                  className="w-full rounded-lg border border-border-subtle bg-bg-subtle px-2.5 py-1.5 text-base md:text-sm text-text-primary"
                />
                <div className="grid grid-cols-1 gap-1.5">
                  <input
                    type="text"
                    value={visitorName}
                    onChange={(e) => setVisitorName(e.target.value)}
                    placeholder="Your name (optional)"
                    aria-label="Your name"
                    data-testid="webchat-visitor-name"
                    className="w-full rounded-lg border border-border-subtle bg-bg-subtle px-2.5 py-1.5 text-xs text-text-primary"
                  />
                  <input
                    type="tel"
                    value={visitorPhone}
                    onChange={(e) => setVisitorPhone(e.target.value)}
                    placeholder="Phone for WhatsApp reply (optional)"
                    aria-label="Your phone"
                    data-testid="webchat-visitor-phone"
                    className="w-full rounded-lg border border-border-subtle bg-bg-subtle px-2.5 py-1.5 text-xs text-text-primary"
                  />
                  <input
                    type="email"
                    value={visitorEmail}
                    onChange={(e) => setVisitorEmail(e.target.value)}
                    placeholder="Email for host reply (optional)"
                    aria-label="Your email"
                    data-testid="webchat-visitor-email"
                    className="w-full rounded-lg border border-border-subtle bg-bg-subtle px-2.5 py-1.5 text-xs text-text-primary"
                  />
                </div>
                <p className="text-[11px] text-text-muted" data-testid="webchat-retention-note">
                  {retentionNote}
                </p>
                <label className="flex items-start gap-2 text-xs text-text-secondary">
                  <input
                    type="checkbox"
                    checked={keepOnDevice}
                    onChange={(e) => handleKeepChange(e.target.checked)}
                    data-testid="webchat-keep-on-device"
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    Keep this chat on this device for {KEEP_ON_DEVICE_DAYS} days
                    <span className="block text-[11px] text-text-muted">Leave this off on a shared or public computer.</span>
                  </span>
                </label>
                {!sending && (
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!messageText.trim()}
                    data-testid="webchat-send-btn"
                    className="inline-flex min-h-11 items-center rounded-lg bg-cta-primary px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)] hover:opacity-90 transition disabled:opacity-50"
                  >
                    Send to host &amp; AI →
                  </button>
                )}
                {sending && <p className="text-xs text-text-muted">Sending message…</p>}
                {sendError && (
                  <p role="alert" className="text-sm text-text-secondary">{sendError}</p>
                )}
              </section>
            </div>

            {/* Footer */}
            <div className="px-4 py-2 border-t border-border-subtle bg-bg-subtle rounded-b-2xl md:rounded-b-2xl">
              <p className="text-xs text-text-muted text-center">
                {hasFaqs ? 'Keyword search · AI answers available' : 'AI answers available'}
              </p>
            </div>
          </div>
        </>
      )}
    </>
  );
}
