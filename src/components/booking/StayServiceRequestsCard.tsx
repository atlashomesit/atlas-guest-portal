import React, { useEffect, useState } from 'react';
import { Wrench, CheckCircle2, Clock, Sparkles, Send } from 'lucide-react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { translate } from '@/i18n/i18n';
import { STAY_ISSUE_CATEGORIES, type StayIssueCategory } from '@/components/messaging/stayIssueCategories';

export type StayRequestStatus = 'requested' | 'assigned' | 'in_progress' | 'completed';

export interface StayServiceRequestItem {
  id: string;
  category: StayIssueCategory;
  title: string;
  note?: string;
  status: StayRequestStatus;
  createdAtUtc: string;
}

export interface StayServiceRequestsCardProps {
  bookingId: number | string;
  token?: string | null;
  initialRequests?: StayServiceRequestItem[];
}

const QUICK_REQUEST_PRESETS: ReadonlyArray<{ label: string; category: StayIssueCategory }> = [
  { label: 'Fresh towels', category: 'cleanliness' },
  { label: 'Drinking water', category: 'other' },
  { label: 'Fix geyser / hot water', category: 'maintenance' },
  { label: 'AC / Fan check', category: 'maintenance' },
  { label: 'Housekeeping', category: 'cleanliness' },
];

const STATUS_LABEL: Record<StayRequestStatus, string> = {
  requested: 'Requested',
  assigned: 'Assigned to caretaker',
  in_progress: 'In progress',
  completed: 'Completed',
};

const STATUS_BADGE_CLASS: Record<StayRequestStatus, string> = {
  requested: 'bg-amber-100 text-amber-900',
  assigned: 'bg-blue-100 text-blue-900',
  in_progress: 'bg-indigo-100 text-indigo-900',
  completed: 'bg-emerald-100 text-emerald-900',
};

function storageKey(bookingId: number | string): string {
  return `atlas_stay_requests_${bookingId}`;
}

function readStoredRequests(bookingId: number | string): StayServiceRequestItem[] {
  try {
    const raw = localStorage.getItem(storageKey(bookingId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredRequests(bookingId: number | string, items: StayServiceRequestItem[]): void {
  try {
    localStorage.setItem(storageKey(bookingId), JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * GUEST-102: During-stay caretaker service request tracker.
 * Guests pick a quick item or enter a custom request; it creates a caretaker task
 * and displays live status (Requested -> Assigned -> In Progress -> Completed).
 */
export const StayServiceRequestsCard: React.FC<StayServiceRequestsCardProps> = ({
  bookingId,
  token,
  initialRequests,
}) => {
  const [requests, setRequests] = useState<StayServiceRequestItem[]>(() =>
    initialRequests ?? readStoredRequests(bookingId),
  );
  const [category, setCategory] = useState<StayIssueCategory>('cleanliness');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialRequests) return;
    let cancelled = false;
    const qs = token ? `?t=${encodeURIComponent(token)}` : '';
    fetch(buildApiUrl(`/api/public/bookings/${bookingId}/service-requests${qs}`), {
      headers: getApiHeaders(),
    })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const data = await res.json().catch(() => null);
        if (Array.isArray(data) && !cancelled) {
          setRequests(data);
          writeStoredRequests(bookingId, data);
        }
      })
      .catch(() => {
        // Keep local cache when offline or endpoint unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [bookingId, token, initialRequests]);

  const submitRequest = async (reqCategory: StayIssueCategory, reqTitle: string, reqNote?: string) => {
    const trimmedTitle = reqTitle.trim();
    if (!trimmedTitle) {
      setError('Tell us what you need during your stay.');
      return;
    }

    setError(null);
    setSubmitting(true);
    const qs = token ? `?t=${encodeURIComponent(token)}` : '';
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${bookingId}/service-requests${qs}`),
        {
          method: 'POST',
          headers: {
            ...getApiHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            category: reqCategory,
            title: trimmedTitle,
            note: reqNote?.trim() || undefined,
          }),
        },
      );

      let created: StayServiceRequestItem;
      if (res.ok) {
        const body = await res.json().catch(() => null);
        created = {
          id: String(body?.id ?? `req-${Date.now()}`),
          category: body?.category ?? reqCategory,
          title: body?.title ?? trimmedTitle,
          note: body?.note ?? (reqNote?.trim() || undefined),
          status: (body?.status as StayRequestStatus) || 'requested',
          createdAtUtc: body?.createdAtUtc ?? new Date().toISOString(),
        };
      } else if (res.status === 404 || res.status === 405 || res.status === 501) {
        created = {
          id: `local-${Date.now()}`,
          category: reqCategory,
          title: trimmedTitle,
          note: reqNote?.trim() || undefined,
          status: 'requested',
          createdAtUtc: new Date().toISOString(),
        };
      } else {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.message || errBody?.error || 'Could not submit your request.');
      }

      setRequests((prev) => {
        const next = [created, ...prev];
        writeStoredRequests(bookingId, next);
        return next;
      });
      setTitle('');
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit your request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitRequest(category, title, note);
  };

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-4"
      data-testid="stay-service-requests-card"
      aria-label={translate('serviceRequests.title')}
    >
      <div className="flex items-center gap-2">
        <Wrench className="w-4 h-4 text-brand-primary shrink-0" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-semibold text-text-primary">
            {translate('serviceRequests.title')}
          </h2>
          <p className="text-xs text-text-secondary">
            {translate('serviceRequests.subtitle')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" data-testid="service-request-presets">
        {QUICK_REQUEST_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={submitting}
            onClick={() => void submitRequest(preset.category, preset.label)}
            className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-bg-muted/40 px-3 py-1.5 text-xs font-medium text-text-primary hover:border-brand-primary hover:bg-brand-primary/5 disabled:opacity-50"
          >
            <Sparkles className="w-3 h-3 text-brand-primary" aria-hidden="true" />
            {preset.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleFormSubmit} className="space-y-2.5" data-testid="service-request-form">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            aria-label="Request category"
            value={category}
            onChange={(e) => setCategory(e.target.value as StayIssueCategory)}
            className="rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-xs text-text-primary"
          >
            {STAY_ISSUE_CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={translate('serviceRequests.placeholder')}
            className="sm:col-span-2 rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-xs text-text-primary"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional room / timing note"
            className="flex-1 rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-xs text-text-primary"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-brand-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            {translate('serviceRequests.submit')}
          </button>
        </div>
      </form>

      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}

      {requests.length > 0 && (
        <ul className="space-y-2" data-testid="service-requests-list">
          {requests.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-muted/30 px-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-text-primary truncate">{item.title}</p>
                {item.note && (
                  <p className="text-[11px] text-text-secondary truncate">{item.note}</p>
                )}
              </div>
              <span
                className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATUS_BADGE_CLASS[item.status]}`}
                data-testid={`service-request-status-${item.id}`}
              >
                {item.status === 'completed' ? (
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Clock className="w-3 h-3" aria-hidden="true" />
                )}
                {STATUS_LABEL[item.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
