import React, { useEffect, useState } from 'react';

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

export async function recordLinkInBioClick(apiBase: string, tenantSlug: string, buttonKey: string): Promise<void> {
  await fetch(`${apiBase}/api/marketing/public/link-in-bio/${encodeURIComponent(tenantSlug)}/click`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ buttonKey }),
  });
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
  const [config, setConfig] = useState<LinkInBioConfig | null>(initialConfig ?? null);
  const [clickedKey, setClickedKey] = useState<string | null>(null);

  useEffect(() => {
    if (initialConfig) return;
    fetch(`${apiBase}/api/marketing/public/link-in-bio/${encodeURIComponent(tenantSlug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setConfig(data);
      })
      .catch(() => {});
  }, [apiBase, tenantSlug, initialConfig]);

  if (!config) {
    return <div className="p-6 text-center text-sm text-slate-500">Loading links...</div>;
  }

  return (
    <main className="mx-auto max-w-md px-4 py-8" data-testid="link-in-bio-page">
      <h1 className="mb-6 text-center text-xl font-semibold text-slate-900">{config.brandName}</h1>
      <div className="flex flex-col gap-3">
        {config.links.map((item) => (
          <a
            key={item.key}
            href={item.url}
            onClick={() => {
              setClickedKey(item.key);
              void recordLinkInBioClick(apiBase, config.tenantSlug, item.key);
            }}
            className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-base font-medium text-slate-900 shadow-sm hover:bg-slate-50"
          >
            {item.label}
          </a>
        ))}
      </div>
      {clickedKey && (
        <p className="mt-4 text-center text-xs text-slate-400" data-testid="link-bio-clicked">
          Opening {clickedKey}
        </p>
      )}
    </main>
  );
};

export const GuestChatFeedbackButtons: React.FC<{
  tenantSlug: string;
  sessionId: string;
  messageId: string;
  apiBase?: string;
}> = ({ tenantSlug, sessionId, messageId, apiBase = '' }) => {
  const [voted, setVoted] = useState<'up' | 'down' | null>(null);

  const handleVote = async (rating: 'up' | 'down') => {
    setVoted(rating);
    await submitGuestChatFeedback(apiBase, tenantSlug, sessionId, messageId, rating);
  };

  return (
    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500" data-testid={`chat-feedback-${messageId}`}>
      <button
        type="button"
        aria-label="Helpful reply"
        disabled={voted !== null}
        onClick={() => void handleVote('up')}
        className={`rounded px-2 py-0.5 border ${voted === 'up' ? 'bg-emerald-50 border-emerald-400 text-emerald-700' : 'border-slate-200'}`}
      >
        👍
      </button>
      <button
        type="button"
        aria-label="Unhelpful reply"
        disabled={voted !== null}
        onClick={() => void handleVote('down')}
        className={`rounded px-2 py-0.5 border ${voted === 'down' ? 'bg-rose-50 border-rose-400 text-rose-700' : 'border-slate-200'}`}
      >
        👎
      </button>
    </div>
  );
};
