/**
 * TASK-1728: Guest Assistant FAQ widget v2 (closes TASK-1465)
 * Floating button bottom-left of listing detail page.
 * Renders listing-specific FAQ from GET /listings/{id}/faq with keyword search.
 * Falls back to AI chat (POST /api/public/chat) when no FAQ matches are found.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X, HelpCircle, ChevronDown, ChevronUp, ThumbsUp, ThumbsDown } from 'lucide-react';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { messageFromApiResponse } from '../utils/serverErrorFromResponse';
import { toSafeRedirectUrl } from '../utils/safeUrl';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useBookingContentVisible } from '../hooks/useBookingContentVisible';
import { LISTING_FAQ_BODY_ATTR, OPEN_LISTING_FAQ_EVENT } from './property/propertyHelpEvents';
import { useTranslation } from '@/hooks/useTranslation';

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

/** AGT-077: one free room in the assistant's side-by-side comparison; the total is the server's checkout price. */
interface RoomComparisonItem {
  name: string;
  bedSetup?: string | null;
  maxGuests: number;
  amenity?: string | null;
  total: number;
  currency: string;
  bookingLink: string;
}

function RoomComparisonCards({ rooms }: { rooms: RoomComparisonItem[] }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-2" data-testid="webchat-room-cards" aria-label={t('sweep.freeRoomsCompared')}>
      {rooms.map((room) => (
        <li key={room.bookingLink} className="rounded-lg border border-border-subtle p-3 text-sm" data-testid="webchat-room-card">
          <p className="font-semibold break-words">{room.name}</p>
          <p className="text-text-muted break-words">
            {[room.bedSetup, room.maxGuests > 0 ? `Sleeps ${room.maxGuests}` : null, room.amenity].filter(Boolean).join(' · ')}
          </p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="font-semibold">
              {new Intl.NumberFormat('en-IN', { style: 'currency', currency: room.currency || 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(room.total)} {t('sweep.total')}
            </span>
            {toSafeRedirectUrl(room.bookingLink) && (
              <a
                href={toSafeRedirectUrl(room.bookingLink)!}
                className="inline-flex min-h-[44px] items-center font-semibold text-cta-primary underline"
              >
                {t('sweep.book')}
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

const KEEP_CHAT_DAYS = 14;
const KEEP_CHAT_MS = KEEP_CHAT_DAYS * 24 * 60 * 60 * 1000;

function webchatStorageKey(listingId: string | number | null): string {
  return `atlas_webchat_session_${listingId ?? 'site'}`;
}

/**
 * OMNI-083: the visitor's chat id. Default (tick box off) it lives in sessionStorage, this tab only. When the visitor ticks
 * "Keep this chat on this device", it lives in localStorage as {id, savedAt} for 14 days; an older record is deleted on read.
 * The id is created only when the visitor first sends (the endpoint needs no login, so a stored id is a key to the chat).
 */
function readStoredWebsiteSession(listingId: string | number | null): { id: string; kept: boolean } | null {
  if (typeof window === 'undefined') return null;
  const key = webchatStorageKey(listingId);
  try {
    const fromSession = window.sessionStorage?.getItem(key);
    if (fromSession && fromSession.trim()) return { id: fromSession.trim(), kept: false };
  } catch {
    // storage unavailable
  }
  try {
    const raw = window.localStorage?.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id?: string; savedAt?: number };
    if (!parsed?.id || typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > KEEP_CHAT_MS) {
      window.localStorage.removeItem(key);
      return null;
    }
    return { id: parsed.id, kept: true };
  } catch {
    try { window.localStorage?.removeItem(key); } catch { /* ignore */ }
    return null;
  }
}

function writeStoredWebsiteSession(listingId: string | number | null, id: string, keepOnDevice: boolean): void {
  if (typeof window === 'undefined') return;
  const key = webchatStorageKey(listingId);
  try {
    if (keepOnDevice) {
      window.sessionStorage?.removeItem(key);
      window.localStorage?.setItem(key, JSON.stringify({ id, savedAt: Date.now() }));
    } else {
      window.localStorage?.removeItem(key);
      window.sessionStorage?.setItem(key, id);
    }
  } catch {
    // storage unavailable: the chat still works for this page view
  }
}

function clearStoredWebsiteSession(listingId: string | number | null): void {
  if (typeof window === 'undefined') return;
  const key = webchatStorageKey(listingId);
  try { window.sessionStorage?.removeItem(key); } catch { /* ignore */ }
  try { window.localStorage?.removeItem(key); } catch { /* ignore */ }
}

function newWebsiteSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // fall through
  }
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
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
 */
export default function GuestAssistant({ listingId, tenantSlug, tenantId }: GuestAssistantProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const bookingContentVisible = useBookingContentVisible();
  const [faqs, setFaqs] = useState<FaqEntry[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetchErrorMessage, setFetchErrorMessage] = useState<string | null>(null);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [roomCards, setRoomCards] = useState<RoomComparisonItem[]>([]);
  const [aiLoading, setAiLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(() => readStoredWebsiteSession(listingId)?.id ?? null);
  const [keepOnDevice, setKeepOnDevice] = useState<boolean>(() => readStoredWebsiteSession(listingId)?.kept ?? false);
  const [message, setMessage] = useState('');
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [visitorEmail, setVisitorEmail] = useState('');
  const [chatMessages, setChatMessages] = useState<WebsiteChatMessage[]>([]);
  const [feedbackByMsgId, setFeedbackByMsgId] = useState<Record<string, 'up' | 'down'>>({});
  const [feedbackSubmittingId, setFeedbackSubmittingId] = useState<string | null>(null);
  const [downvoteCommentMsgId, setDownvoteCommentMsgId] = useState<string | null>(null);
  const [downvoteComment, setDownvoteComment] = useState('');
  const [downvoteNoteSentId, setDownvoteNoteSentId] = useState<string | null>(null);
  const [retentionNote, setRetentionNote] = useState<string>(
    'Your chat messages and contact details are kept for up to 90 days so the host can reply.',
  );
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const stored = readStoredWebsiteSession(listingId);
    setSessionId(stored?.id ?? null);
    setKeepOnDevice(stored?.kept ?? false);
    setChatMessages([]);
    setRoomCards([]);
  }, [listingId]);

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
          setFetchErrorMessage(t('sweep.weCouldnTLoadAnswersRight'));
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
      setAiReply(null);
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
      if (!res.ok) return;
      const data = await res.json() as {
        messages?: WebsiteChatMessage[];
        retentionNote?: string;
      };
      if (Array.isArray(data.messages)) {
        setChatMessages(data.messages);
      }
      if (data.retentionNote) {
        setRetentionNote(data.retentionNote);
      }
    } catch {
      // Non-blocking poll
    }
  }, [tenantSlug, tenantId]);

  // OMNI-083: when the visitor comes back, show the earlier messages and the host's replies, then keep polling while open.
  useEffect(() => {
    if (!isOpen || !sessionId) return undefined;
    void fetchSessionMessages(sessionId);
    const timer = window.setInterval(() => {
      void fetchSessionMessages(sessionId);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isOpen, sessionId, fetchSessionMessages]);

  const handleAskAi = useCallback(async () => {
    const trimmed = message.trim() || query.trim();
    if (!trimmed) return;
    const outgoingSid = sessionId ?? newWebsiteSessionId();
    setAiLoading(true);
    setAiReply(null);
    setRoomCards([]);
    try {
      const urlTenant = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('tenant')?.trim()
        : null;
      const effectiveTenant = tenantSlug || urlTenant || null;
      const url = buildApiUrl('/api/public/chat');
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          ...getApiHeaders(effectiveTenant),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: trimmed,
          listingId: Number(listingId),
          sessionId: outgoingSid,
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
        rooms?: RoomComparisonItem[] | null;
        assistantMessageId?: number | null;
      };
      setRoomCards(Array.isArray(data.rooms) && data.rooms.length > 1 ? data.rooms : []);
      const replyText = data.reply ?? 'No answer available. Please contact the host directly.';
      setAiReply(replyText);
      if (data.retentionNote) setRetentionNote(data.retentionNote);
      const effectiveSid = data.sessionId || outgoingSid;
      setSessionId(effectiveSid);
      writeStoredWebsiteSession(listingId, effectiveSid, keepOnDevice);
      setMessage('');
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
          id: data.assistantMessageId ?? (Date.now() + 1),
          direction: 'outbound',
          senderName: 'Assistant',
          body: replyText,
          sentAtUtc: new Date().toISOString(),
        },
      ]);
      void fetchSessionMessages(effectiveSid);
    } catch {
      setAiReply('Unable to get an AI answer right now. Please contact the host directly.');
    } finally {
      setAiLoading(false);
    }
  }, [message, query, listingId, tenantSlug, tenantId, sessionId, keepOnDevice, visitorName, visitorPhone, visitorEmail, fetchSessionMessages]);

  const handleKeepToggle = useCallback((checked: boolean) => {
    setKeepOnDevice(checked);
    if (sessionId) writeStoredWebsiteSession(listingId, sessionId, checked);
  }, [listingId, sessionId]);

  // AGT-084: Visitor thumbs-up / thumbs-down rating on website chat AI replies (routes downvotes to host Corrections).
  const handleMessageFeedback = useCallback(async (
    msgId: string,
    rating: 'up' | 'down',
    replyText: string,
    comment?: string,
  ) => {
    const activeSid = sessionId;
    if (!activeSid) return;
    const urlTenant = typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('tenant')?.trim()
      : null;
    const effectiveTenant = tenantSlug || urlTenant || '';

    setFeedbackByMsgId((prev) => ({ ...prev, [msgId]: rating }));
    setFeedbackSubmittingId(msgId);
    try {
      const url = buildApiUrl('/api/public/guest-chat/feedback');
      await fetch(url, {
        method: 'POST',
        headers: {
          ...getApiHeaders(effectiveTenant || null),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tenantSlug: effectiveTenant,
          sessionId: activeSid,
          messageId: msgId,
          rating,
          replyText: replyText.slice(0, 1500),
          ...(comment && comment.trim() ? { comment: comment.trim().slice(0, 500) } : {}),
        }),
      });
      if (rating === 'down') {
        if (comment && comment.trim()) {
          setDownvoteComment('');
          setDownvoteCommentMsgId(null);
          setDownvoteNoteSentId(msgId);
        } else {
          setDownvoteCommentMsgId(msgId);
          setDownvoteComment('');
        }
      } else {
        setDownvoteCommentMsgId((prev) => (prev === msgId ? null : prev));
      }
    } catch {
      // Non-blocking feedback submit
    } finally {
      setFeedbackSubmittingId((prev) => (prev === msgId ? null : prev));
    }
  }, [sessionId, tenantSlug]);

  // OMNI-083: "Not you?" on a shared browser - forget the chat and the contact details so the next message starts fresh.
  const handleNewChat = useCallback(() => {
    clearStoredWebsiteSession(listingId);
    setSessionId(null);
    setKeepOnDevice(false);
    setChatMessages([]);
    setFeedbackByMsgId({});
    setDownvoteCommentMsgId(null);
    setDownvoteComment('');
    setDownvoteNoteSentId(null);
    setRoomCards([]);
    setMessage('');
    setVisitorName('');
    setVisitorPhone('');
    setVisitorEmail('');
    setAiReply(null);
  }, [listingId]);

  const handleToggle = useCallback((idx: number) => {
    setExpandedIdx((prev) => (prev === idx ? null : idx));
  }, []);

  // Reset any prior AI reply when the query actually changes — must NOT run during
  // render (a set-state-during-render inside the useMemo below triggered React's
  // "cannot update a component while rendering" warning and dropped the reply). (TASK-4461)
  useEffect(() => {
    setAiReply(null);
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return faqs;
    return faqs.filter(
      (e) => e.q.toLowerCase().includes(q) || e.a.toLowerCase().includes(q),
    );
  }, [faqs, query]);

  // The phone sticky bar hides this floating trigger; its Chat chooser offers the panel instead and opens it through
  // OPEN_LISTING_FAQ_EVENT. OMNI-083: every listing has the panel now (a visitor can always message the host), FAQs or not.
  const validListing = !!listingId && !isNaN(Number(listingId));
  useEffect(() => {
    if (!validListing) return undefined;
    document.body.setAttribute(LISTING_FAQ_BODY_ATTR, 'true');
    return () => document.body.removeAttribute(LISTING_FAQ_BODY_ATTR);
  }, [validListing]);
  useEffect(() => {
    if (!validListing) return undefined;
    const openFromChooser = () => setIsOpen(true);
    window.addEventListener(OPEN_LISTING_FAQ_EVENT, openFromChooser);
    return () => window.removeEventListener(OPEN_LISTING_FAQ_EVENT, openFromChooser);
  }, [validListing]);

  // Don't render if no valid listing
  if (!listingId || isNaN(Number(listingId))) return null;

  return (
    <>
      {/* Floating trigger — bottom-left to avoid collision with SupportWidget (bottom-right) */}
      {!isOpen && !bookingContentVisible && (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setIsOpen(true)}
          data-testid="guest-faq-trigger"
          aria-label={t('sweep.faqsViewFrequentlyAskedQuestions')}
          title={t('footer.navFaqs')}
          style={{
            bottom: 'calc(var(--safe-area-bottom, env(safe-area-inset-bottom, 0px)) + var(--pp-sticky-bar-offset, 0px) + var(--atlas-cookie-bar-h, 0px) + 20px)',
          }}
          className={[
            'fixed left-4 z-[var(--z-floating)]',
            'inline-flex items-center gap-2 rounded-full',
            'border border-border-subtle bg-bg-surface px-3.5 py-2.5',
            'text-sm font-semibold text-text-primary',
            'shadow-level3 ring-1 ring-border-subtle',
            'transition hover:-translate-y-0.5 hover:shadow-level4',
            'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-primary',
          ].join(' ')}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--cta-primary)_12%,transparent)] text-accent-primary">
            <HelpCircle size={16} aria-hidden="true" />
          </span>
          <span className="guest-faq-trigger-label hidden sm:block">{t('footer.navFaqs')}</span>
        </button>
      )}

      {/* FAQ Drawer */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            role="presentation"
            className="fixed inset-0 bg-black/30 backdrop-blur-[2px] z-[var(--z-modal-scrim,90)]"
            onClick={() => setIsOpen(false)}
          />

          {/* Panel — full-width sheet on mobile, card on md+ */}
          <div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label={t('sweep.listingFaq')}
            className={[
              'fixed bottom-0 left-0 right-0 z-[calc(var(--z-modal-scrim,90)+1)]',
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
                  {t('sweep.questionsAnswers')}
                </h2>
                {!loading && (
                  <p className="text-xs text-text-muted mt-0.5">
                    {faqs.length === 0
                      ? 'No FAQs available'
                      : `${faqs.length} FAQ${faqs.length !== 1 ? 's' : ''} for this listing`}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="flex-shrink-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-text-muted hover:bg-bg-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-cta-primary"
                onClick={() => setIsOpen(false)}
                aria-label={t('sweep.closeFaqPanel')}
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
                  placeholder={t('sweep.searchQuestions')}
                  aria-label={t('sweep.searchFaqs')}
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
                    aria-label={t('sweep.loadingFaqs')}
                    role="status"
                    className="h-6 w-6 rounded-full border-2 border-border-subtle border-t-cta-primary animate-spin"
                  />
                </div>
              )}

              {fetchErrorMessage && !loading && (
                <p className="py-8 text-center text-sm text-text-muted">{fetchErrorMessage}</p>
              )}

              {!loading && !fetchErrorMessage && filtered.length === 0 && (
                <div className="py-6 px-1 text-center">
                  <p className="text-sm text-text-muted mb-3">
                    {query.trim() ? 'No matching FAQ found.' : 'No FAQs for this listing yet.'}
                  </p>
                </div>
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

              {!loading && (
                <section className="mt-2 border-t border-border-subtle pt-3 space-y-2 text-left" data-testid="webchat-host-section" aria-label={t('sweep.messageTheHost')}>
                  <h3 className="text-sm font-semibold text-text-primary">{t('sweep.messageTheHost')}</h3>
                  {chatMessages.length > 0 && (
                    <div className="space-y-2" data-testid="webchat-thread-messages">
                      {chatMessages.map((msg) => {
                        const msgKey = String(msg.id);
                        const rated = feedbackByMsgId[msgKey];
                        const isAssistant = msg.direction === 'outbound';
                        const isBusy = feedbackSubmittingId === msgKey;
                        return (
                          <div
                            key={`${msg.id}-${msg.sentAtUtc}`}
                            data-testid={`webchat-msg-${msg.direction}`}
                            className="rounded-xl border border-border-subtle bg-bg-subtle p-2.5 text-sm text-text-secondary"
                          >
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-muted mb-0.5">
                              {msg.direction === 'inbound' ? (msg.senderName || 'You') : (msg.senderName || 'Host / Assistant')}
                            </p>
                            <p className="break-words">{renderChatBodyWithLinks(msg.body)}</p>
                            {isAssistant && sessionId && (
                              <div
                                className="mt-2 flex flex-wrap items-center gap-1.5"
                                data-testid={`webchat-feedback-bar-${msgKey}`}
                              >
                                <span className="text-[11px] text-text-muted mr-0.5">{t('sweep.helpful')}</span>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  aria-label={t('sweep.helpfulReply')}
                                  aria-pressed={rated === 'up'}
                                  data-testid={`webchat-feedback-up-${msgKey}`}
                                  onClick={() => void handleMessageFeedback(msgKey, 'up', msg.body)}
                                  className={[
                                    'inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition',
                                    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-cta-primary',
                                    rated === 'up'
                                      ? 'border-cta-primary bg-cta-primary text-[var(--text-on-cta)]'
                                      : 'border-border-subtle bg-bg-surface text-text-muted hover:text-text-primary',
                                  ].join(' ')}
                                >
                                  <ThumbsUp size={13} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  aria-label={t('sweep.notHelpfulReply')}
                                  aria-pressed={rated === 'down'}
                                  data-testid={`webchat-feedback-down-${msgKey}`}
                                  onClick={() => void handleMessageFeedback(msgKey, 'down', msg.body)}
                                  className={[
                                    'inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition',
                                    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-cta-primary',
                                    rated === 'down'
                                      ? 'border-red-600 bg-red-600 text-white'
                                      : 'border-border-subtle bg-bg-surface text-text-muted hover:text-text-primary',
                                  ].join(' ')}
                                >
                                  <ThumbsDown size={13} aria-hidden="true" />
                                </button>
                                {rated === 'up' && (
                                  <span className="text-[11px] text-text-muted" data-testid={`webchat-feedback-status-${msgKey}`}>
                                    {t('sweep.thanks')}
                                  </span>
                                )}
                                {rated === 'down' && (
                                  <span className="text-[11px] text-text-muted" data-testid={`webchat-feedback-status-${msgKey}`}>
                                    {downvoteNoteSentId === msgKey ? 'Sent to host for review.' : 'Shared with the host.'}
                                  </span>
                                )}
                              </div>
                            )}
                            {isAssistant && downvoteCommentMsgId === msgKey && (
                              <div className="mt-2 flex flex-col gap-1.5" data-testid={`webchat-feedback-comment-box-${msgKey}`}>
                                <input
                                  type="text"
                                  value={downvoteComment}
                                  onChange={(e) => setDownvoteComment(e.target.value)}
                                  placeholder={t('sweep.whatWasWrongOptional')}
                                  aria-label={t('sweep.tellTheHostWhatWasWrong')}
                                  data-testid={`webchat-feedback-comment-input-${msgKey}`}
                                  maxLength={300}
                                  className="w-full rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1.5 text-xs text-text-primary"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy || !downvoteComment.trim()}
                                    data-testid={`webchat-feedback-comment-submit-${msgKey}`}
                                    onClick={() => void handleMessageFeedback(msgKey, 'down', msg.body, downvoteComment)}
                                    className="inline-flex min-h-[36px] items-center rounded-lg bg-cta-primary px-3 py-1 text-xs font-semibold text-[var(--text-on-cta)] disabled:opacity-50"
                                  >
                                    {t('sweep.sendNote')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDownvoteCommentMsgId(null)}
                                    className="inline-flex min-h-[36px] items-center px-2 py-1 text-xs text-text-muted underline"
                                  >
                                    {t('selfCheckIn.skip')}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {roomCards.length > 1 && <RoomComparisonCards rooms={roomCards} />}
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={t('sweep.writeYourMessageToTheHost')}
                    aria-label={t('sweep.yourMessageToTheHost')}
                    data-testid="webchat-message"
                    rows={2}
                    className="w-full rounded-lg border border-border-subtle bg-bg-subtle px-2.5 py-1.5 text-sm text-text-primary"
                  />
<div className="space-y-2 text-left">
                    <div className="grid grid-cols-1 gap-1.5">
                      <input
                        type="text"
                        value={visitorName}
                        onChange={(e) => setVisitorName(e.target.value)}
                        placeholder={t('giftCertificates.yourNameOptional')}
                        aria-label={t('quickPay.yourNamePlaceholder')}
                        data-testid="webchat-visitor-name"
                        className="w-full rounded-lg border border-border-subtle bg-bg-subtle px-2.5 py-1.5 text-xs text-text-primary"
                      />
                      <input
                        type="tel"
                        value={visitorPhone}
                        onChange={(e) => setVisitorPhone(e.target.value)}
                        placeholder={t('sweep.phoneForWhatsappReplyOptional')}
                        aria-label={t('sweep.yourPhone')}
                        data-testid="webchat-visitor-phone"
                        className="w-full rounded-lg border border-border-subtle bg-bg-subtle px-2.5 py-1.5 text-xs text-text-primary"
                      />
                      <input
                        type="email"
                        value={visitorEmail}
                        onChange={(e) => setVisitorEmail(e.target.value)}
                        placeholder={t('sweep.emailForHostReplyOptional')}
                        aria-label={t('sweep.yourEmail')}
                        data-testid="webchat-visitor-email"
                        className="w-full rounded-lg border border-border-subtle bg-bg-subtle px-2.5 py-1.5 text-xs text-text-primary"
                      />
                    </div>
                    <p className="text-[11px] text-text-muted" data-testid="webchat-retention-note">
                      {retentionNote}
                    </p>
                    {!aiLoading && (
                      <button
                        type="button"
                        onClick={() => void handleAskAi()}
                        data-testid="webchat-send-btn"
                        className="inline-flex min-h-11 items-center rounded-lg bg-cta-primary px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)] hover:opacity-90 transition"
                      >
                        {t('sweep.sendToHostAi')}
                      </button>
                    )}
                    {aiLoading && (
                      <p className="text-xs text-text-muted">{t('sweep.sendingMessage')}</p>
                    )}
                    {aiReply && chatMessages.length === 0 && (
                      <div className="mt-2 rounded-xl border border-border-subtle bg-bg-subtle p-3 text-left text-sm text-text-secondary">
                        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted mb-1">{t('sweep.aiAnswer')}</p>
                        <p className="break-words">{renderChatBodyWithLinks(aiReply)}</p>
                      </div>
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-text-muted">
                    <input
                      type="checkbox"
                      checked={keepOnDevice}
                      onChange={(e) => handleKeepToggle(e.target.checked)}
                      data-testid="webchat-keep-device"
                    />
                    {t('sweep.keepThisChatOnThisDevice')} {KEEP_CHAT_DAYS} {t('sweep.days')}
                  </label>
                  {sessionId && (
                    <button
                      type="button"
                      onClick={handleNewChat}
                      data-testid="webchat-new-chat"
                      className="text-[11px] font-medium text-text-muted underline"
                    >
                      {t('sweep.notYouStartANewChat')}
                    </button>
                  )}
                </section>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2 border-t border-border-subtle bg-bg-subtle rounded-b-2xl md:rounded-b-2xl">
              <p className="text-xs text-text-muted text-center">
                {t('sweep.keywordSearchAiAnswersAvailable')}
              </p>
            </div>
          </div>
        </>
      )}
    </>
  );
}
