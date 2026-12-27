import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getApiBaseUrl, getRuntimeConfig, hasRuntimeConfig } from '@/runtime-config';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';
import { useTranslation } from '@/hooks/useTranslation';

export interface LinkInBioItem {
  key: 'book_direct' | 'offers' | 'whatsapp' | 'directions';
  label: string;
  url: string;
}

export interface LinkInBioConfig {
  tenantSlug: string;
  brandName: string;
  links: LinkInBioItem[];
}

export function isSafeHttpsUrl(rawUrl: string | null | undefined): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!/^https:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      Boolean(parsed.hostname) &&
      parsed.username === '' &&
      parsed.password === ''
    );
  } catch {
    return false;
  }
}

export function isExternalBioLink(item: LinkInBioItem): boolean {
  if (item.key === 'whatsapp' || item.key === 'directions') {
    return true;
  }
  return /^https?:\/\/(wa\.me|api\.whatsapp\.com|www\.google\.com\/maps|maps\.google\.|maps\.app\.goo\.gl)/i.test(item.url);
}

export async function recordLinkInBioClick(apiBase: string, tenantSlug: string, buttonKey: string): Promise<void> {
  try {
    await fetch(`${apiBase}/api/marketing/public/link-in-bio/${encodeURIComponent(tenantSlug)}/click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ buttonKey }),
      keepalive: true,
    });
  } catch {
    // Non-fatal analytics beacon; navigation must never fail if click tracking fails.
  }
}

export async function submitGuestChatFeedback(
  apiBase: string,
  tenantSlug: string,
  sessionId: string,
  messageId: string,
  rating: 'up' | 'down',
  comment?: string
): Promise<{ ok: boolean; routedToCorrections?: boolean }> {
  const res = await fetch(`${apiBase}/api/public/guest-chat/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tenantSlug, sessionId, messageId, rating, comment }),
  });
  return res.json();
}

export const LinkInBioPage: React.FC<{
  tenantSlug: string;
  apiBase?: string;
  initialConfig?: LinkInBioConfig;
}> = ({ tenantSlug, apiBase = '', initialConfig }) => {
  const { t } = useTranslation();
  const [config, setConfig] = useState<LinkInBioConfig | null>(initialConfig ?? null);
  const [loading, setLoading] = useState<boolean>(!initialConfig);
  const [error, setError] = useState<string | null>(null);
  const [clickedKey, setClickedKey] = useState<string | null>(null);

  useEffect(() => {
    if (initialConfig) {
      setConfig(initialConfig);
      setLoading(false);
      setError(null);
      return;
    }
    const cleanSlug = tenantSlug.trim();
    if (!cleanSlug) {
      setLoading(false);
      setError(t('sweep.thisLinksPageCouldNotBe'));
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`${apiBase}/api/marketing/public/link-in-bio/${encodeURIComponent(cleanSlug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data && Array.isArray(data.links)) {
          setConfig(data as LinkInBioConfig);
        } else {
          setError(t('sweep.thisLinksPageCouldNotBe'));
        }
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError(t('sweep.couldNotLoadLinksRightNow'));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBase, tenantSlug, initialConfig]);

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-page flex items-center justify-center px-4 py-10">
        <section
          className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8 text-center shadow-level1"
          data-testid="link-in-bio-loading"
        >
          <h1 className="text-xl font-semibold text-text-primary">{t('sweep.loadingLinks')}</h1>
        </section>
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="min-h-screen bg-bg-page flex items-center justify-center px-4 py-10">
        <section
          className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8 text-center shadow-level1 space-y-5"
          data-testid="link-in-bio-error"
        >
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-text-primary">
              {t('reviewSubmit.linkNotFoundTitle')}
            </h1>
            <p className="text-sm text-text-secondary">{error ?? t('sweep.thisLinksPageCouldNotBe')}</p>
          </div>
          <a
            href="/"
            data-testid="link-in-bio-back-home"
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)] transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 focus-visible:ring-offset-2"
          >
            {t('favorites.backToHome')}
          </a>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-page flex items-center justify-center px-4 py-10">
      <section
        className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8 shadow-level1"
        data-testid="link-in-bio-page"
      >
        <h1 className="mb-2 text-center text-2xl font-bold tracking-tight text-text-primary">{config.brandName}</h1>
        <p className="mb-6 text-center text-sm text-text-secondary">{t('sweep.directBookingOffersQuickHelp')}</p>
        <div className="flex flex-col gap-3">
          {config.links.filter((item) => isSafeHttpsUrl(item.url)).map((item) => {
            const external = isExternalBioLink(item);
            return (
              <a
                key={item.key}
                href={item.url}
                target={external ? '_blank' : undefined}
                rel={external ? 'noopener noreferrer' : undefined}
                onClick={() => {
                  setClickedKey(item.key);
                  void recordLinkInBioClick(apiBase, config.tenantSlug, item.key);
                }}
                data-testid={`link-bio-btn-${item.key}`}
                className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-center text-base font-semibold text-text-primary shadow-sm transition-colors hover:bg-bg-muted"
              >
                {item.label}
              </a>
            );
          })}
        </div>
        {clickedKey && (
          <p className="mt-4 text-center text-xs text-text-muted" data-testid="link-bio-clicked">{t('sweep.opening', { clickedKey })}</p>
        )}
      </section>
    </div>
  );
};

function resolveSafeApiBase(): string {
  try {
    const raw = getApiBaseUrl();
    return raw ? raw.replace(/\/$/, '') : '';
  } catch {
    return '';
  }
}

/**
 * MKTG-119: Route wrapper for `/links` (resolves host tenant from domain context) and `/links/:tenantSlug`.
 */
export default function LinkInBioRoutePage() {
  const { tenantSlug: paramSlug } = useParams<{ tenantSlug?: string }>();
  const contextSlug = getTenantContext()?.slug?.trim();
  const fallbackKey = hasRuntimeConfig() ? getRuntimeConfig().tenantKey?.trim() : undefined;
  const resolved =
    paramSlug?.trim() ||
    (contextSlug && contextSlug.toLowerCase() !== 'marketplace' ? contextSlug : '') ||
    getTenantSlug({ fallbackSlug: fallbackKey })?.trim() ||
    '';
  const tenantSlug = resolved.toLowerCase() === 'marketplace' ? '' : resolved;
  const apiBase = resolveSafeApiBase();

  return <LinkInBioPage tenantSlug={tenantSlug} apiBase={apiBase} />;
}

export const GuestChatFeedbackButtons: React.FC<{
  tenantSlug: string;
  sessionId: string;
  messageId: string;
  apiBase?: string;
}> = ({ tenantSlug, sessionId, messageId, apiBase = '' }) => {
  const { t } = useTranslation();
  const [voted, setVoted] = useState<'up' | 'down' | null>(null);

  const handleVote = async (rating: 'up' | 'down') => {
    setVoted(rating);
    await submitGuestChatFeedback(apiBase, tenantSlug, sessionId, messageId, rating);
  };

  return (
    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500" data-testid={`chat-feedback-${messageId}`}>
      <button
        type="button"
        aria-label={t('sweep.helpfulReply')}
        disabled={voted !== null}
        onClick={() => void handleVote('up')}
        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 py-2 border ${voted === 'up' ? 'bg-emerald-50 border-emerald-400 text-emerald-700' : 'border-slate-200'}`}
      >
        👍
      </button>
      <button
        type="button"
        aria-label={t('sweep.unhelpfulReply')}
        disabled={voted !== null}
        onClick={() => void handleVote('down')}
        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 py-2 border ${voted === 'down' ? 'bg-rose-50 border-rose-400 text-rose-700' : 'border-slate-200'}`}
      >
        👎
      </button>
    </div>
  );
};
