import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { buildApiUrl } from '@/api/client';
import { useTranslation } from '@/hooks/useTranslation';

type ThreadMessage = { id: string; sender: 'guest' | 'host'; body: string; createdAt: string };

type LoadState = 'loading' | 'ready' | 'notFound' | 'error';

function mapMessages(raw: unknown): ThreadMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((m: { id?: string | number; sender?: string; body?: string; createdAt?: string }, idx) => ({
    id: String(m.id ?? idx),
    sender: m.sender === 'host' ? 'host' : 'guest',
    body: String(m.body ?? ''),
    createdAt: m.createdAt ?? '',
  }));
}

/**
 * MKT-110: the page behind the reply-alert link `/marketplace/inquiries/:token`. Shows the Ask-the-Host thread
 * (`GET /marketplace/inquiries/{token}`) and lets the guest reply (`POST .../messages`).
 */
export default function MarketplaceInquiryThreadPage() {
  const { t } = useTranslation();
  const { token = '' } = useParams<{ token: string }>();
  const [state, setState] = useState<LoadState>('loading');
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    const trimmedToken = token.trim();
    if (!trimmedToken) {
      setMessages([]);
      setError(null);
      setState('notFound');
      return;
    }
    try {
      const res = await fetch(buildApiUrl(`/marketplace/inquiries/${encodeURIComponent(trimmedToken)}`), { signal });
      if (signal?.aborted) return;
      if (res.status === 404) {
        setState('notFound');
        return;
      }
      if (!res.ok) {
        setState('error');
        return;
      }
      const data = await res.json();
      if (signal?.aborted) return;
      setMessages(mapMessages(data?.messages));
      setState('ready');
    } catch {
      if (!signal?.aborted) setState('error');
    }
  }, [token]);

  useEffect(() => {
    const ac = new AbortController();
    setMessages([]);
    setError(null);
    setState('loading');
    void load(ac.signal);
    return () => ac.abort();
  }, [load]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = reply.trim();
    if (!body || sending || sendingRef.current || !token.trim()) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl(`/marketplace/inquiries/${encodeURIComponent(token.trim())}/messages`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(typeof err?.error === 'string' && err.error.trim() ? err.error : t('sweep.weCouldNotSendYourMessage'));
        return;
      }
      setReply('');
      await load();
    } catch {
      setError(t('sweep.weCouldNotReachTheHost'));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  if (state === 'loading') {
    return <main className="mx-auto max-w-xl px-4 py-8" data-testid="mkt-inquiry-loading">{t('sweep.loadingYourConversation')}</main>;
  }
  if (state === 'notFound') {
    return (
      <main className="mx-auto max-w-xl px-4 py-8" data-testid="mkt-inquiry-not-found">
        <h1 className="text-xl font-semibold">{t('sweep.thisConversationWasNotFound')}</h1>
        <p className="mt-2 text-sm text-text-muted">{t('sweep.theLinkMayBeIncompleteCheck')}</p>
        <Link className="mt-4 inline-block underline" to="/">{t('favorites.backToHome')}</Link>
      </main>
    );
  }
  if (state === 'error') {
    return (
      <main className="mx-auto max-w-xl px-4 py-8" data-testid="mkt-inquiry-error">
        <p>{t('sweep.weCouldNotLoadThisConversation')}</p>
        <button type="button" className="mt-3 min-h-[44px] rounded-lg border px-4" onClick={() => { setState('loading'); void load(); }}>
          {t('yourBooking.tryAgain')}
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-6" data-testid="mkt-inquiry-thread">
      <h1 className="text-xl font-semibold">{t('sweep.yourConversationWithTheHost')}</h1>
      <ul className="mt-4 space-y-3" aria-label={t('sweep.messages')}>
        {messages.map((m) => (
          <li
            key={m.id}
            data-testid={`mkt-inquiry-msg-${m.sender}`}
            className={`rounded-xl px-3 py-2 text-sm ${m.sender === 'host' ? 'bg-gray-100 mr-8' : 'bg-black text-white ml-8'}`}
          >
            <span className="block text-xs opacity-70">{m.sender === 'host' ? 'Host' : 'You'}</span>
            {m.body}
          </li>
        ))}
      </ul>
      <form className="mt-4 flex flex-col gap-2" onSubmit={send}>
        <label htmlFor="mkt-inquiry-reply" className="text-sm font-medium">{t('sweep.yourReply')}</label>
        <textarea
          id="mkt-inquiry-reply"
          data-testid="mkt-inquiry-reply"
          className="min-h-[88px] rounded-xl border border-border px-3 py-2"
          maxLength={1000}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
        />
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={sending || !reply.trim()} className="min-h-[44px] rounded-xl bg-black px-4 text-white disabled:opacity-50">
          {sending ? 'Sending...' : 'Send reply'}
        </button>
      </form>
    </main>
  );
}
