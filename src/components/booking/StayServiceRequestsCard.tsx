import React, { useEffect, useState } from 'react';
import { Wrench, CheckCircle2, Clock, Sparkles, Send } from 'lucide-react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/i18n';
import { STAY_ISSUE_CATEGORIES, type StayIssueCategory } from '@/components/messaging/stayIssueCategories';
import { serverReason } from '@/utils/serverReason';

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
  hostPhone?: string | null;
  initialRequests?: StayServiceRequestItem[];
}

const QUICK_REQUEST_PRESETS: ReadonlyArray<{ labelKey: string; category: StayIssueCategory }> = [
  { labelKey: 'serviceRequests.presetTowels', category: 'cleanliness' },
  { labelKey: 'serviceRequests.presetWater', category: 'other' },
  { labelKey: 'serviceRequests.presetGeyser', category: 'maintenance' },
  { labelKey: 'serviceRequests.presetAcFan', category: 'maintenance' },
  { labelKey: 'serviceRequests.presetHousekeeping', category: 'cleanliness' },
];

const STATUS_LABEL_KEY: Record<StayRequestStatus, string> = {
  requested: 'serviceRequests.statusRequested',
  assigned: 'serviceRequests.statusAssigned',
  in_progress: 'serviceRequests.statusInProgress',
  completed: 'serviceRequests.statusCompleted',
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

function isSavedServerItem(item: unknown): item is StayServiceRequestItem {
  if (!item || typeof item !== 'object') return false;
  const id = String((item as { id?: unknown }).id ?? '').trim();
  return id.length > 0 && !id.startsWith('local-');
}

function readStoredRequests(bookingId: number | string): StayServiceRequestItem[] {
  try {
    const raw = localStorage.getItem(storageKey(bookingId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(isSavedServerItem);
    // GUEST-136: Purge any earlier fake local- cached items immediately.
    if (valid.length !== parsed.length) {
      writeStoredRequests(bookingId, valid);
    }
    return valid;
  } catch {
    return [];
  }
}

function writeStoredRequests(bookingId: number | string, items: StayServiceRequestItem[]): void {
  try {
    const valid = items.filter(isSavedServerItem);
    if (valid.length === 0) {
      localStorage.removeItem(storageKey(bookingId));
    } else {
      localStorage.setItem(storageKey(bookingId), JSON.stringify(valid));
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * GUEST-102 / GUEST-136: During-stay caretaker service request tracker.
 * Only server-saved requests (with a real id) are shown as "Requested".
 * Failed/404/405/501/offline requests never fake success, keep the guest's typed text,
 * and show the host phone number so the guest can call directly.
 */
export const StayServiceRequestsCard: React.FC<StayServiceRequestsCardProps> = ({
  bookingId,
  token,
  hostPhone,
  initialRequests,
}) => {
  const { t } = useTranslation();
  const [requests, setRequests] = useState<StayServiceRequestItem[]>(() =>
    (initialRequests ?? readStoredRequests(bookingId)).filter(isSavedServerItem),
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
          const valid = data.filter(isSavedServerItem);
          setRequests(valid);
          writeStoredRequests(bookingId, valid);
        }
      })
      .catch(() => {
        // Keep only previously server-verified items when offline
      });

    return () => {
      cancelled = true;
    };
  }, [bookingId, token, initialRequests]);

  const callHostMessage = () =>
    hostPhone?.trim()
      ? t('serviceRequests.sendFailedWithPhone', { phone: hostPhone.trim() })
      : t('serviceRequests.sendFailedGeneric');

  const submitRequest = async (reqCategory: StayIssueCategory, reqTitle: string, reqNote?: string) => {
    const trimmedTitle = reqTitle.trim();
    if (!trimmedTitle) {
      setError(t('serviceRequests.emptyTitleError'));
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

      if (!res.ok) {
        if (res.status === 404 || res.status === 405 || res.status === 501) {
          setError(callHostMessage());
          return;
        }
        setError(serverReason(await res.json().catch(() => null)) ?? callHostMessage());
        return;
      }

      const body = await res.json().catch(() => null);
      const savedId = String(body?.id ?? '').trim();
      if (!savedId || savedId.startsWith('local-')) {
        setError(callHostMessage());
        return;
      }

      const created: StayServiceRequestItem = {
        id: savedId,
        category: body?.category ?? reqCategory,
        title: body?.title ?? trimmedTitle,
        note: body?.note ?? (reqNote?.trim() || undefined),
        status: (body?.status as StayRequestStatus) || 'requested',
        createdAtUtc: body?.createdAtUtc ?? new Date().toISOString(),
      };

      setRequests((prev) => {
        const next = [created, ...prev.filter(isSavedServerItem)];
        writeStoredRequests(bookingId, next);
        return next;
      });
      setTitle('');
      setNote('');
    } catch {
      setError(callHostMessage());
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitRequest(category, title, note);
  };

  const cleanPhoneHref = hostPhone?.replace(/[^\d+]/g, '') || '';

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-4"
      data-testid="stay-service-requests-card"
      aria-label={t('serviceRequests.title')}
    >
      <div className="flex items-center gap-2">
        <Wrench className="w-4 h-4 text-brand-primary shrink-0" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-semibold text-text-primary">
            {t('serviceRequests.title')}
          </h2>
          <p className="text-xs text-text-secondary">
            {t('serviceRequests.subtitle')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" data-testid="service-request-presets">
        {QUICK_REQUEST_PRESETS.map((preset) => {
          const presetLabel = t(preset.labelKey);
          return (
            <button
              key={preset.labelKey}
              type="button"
              disabled={submitting}
              onClick={() => void submitRequest(preset.category, presetLabel)}
              className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-bg-muted/40 px-3 py-1.5 text-xs font-medium text-text-primary hover:border-brand-primary hover:bg-brand-primary/5 disabled:opacity-50"
            >
              <Sparkles className="w-3 h-3 text-brand-primary" aria-hidden="true" />
              {presetLabel}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleFormSubmit} className="space-y-2.5" data-testid="service-request-form">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            aria-label={t('serviceRequests.categoryLabel')}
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
            placeholder={t('serviceRequests.placeholder')}
            className="sm:col-span-2 rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-xs text-text-primary"
          />
        </div>
        <div className="flex items-center gap-2 max-sm:flex-col max-sm:items-stretch">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('serviceRequests.optionalNotePlaceholder')}
            className="flex-1 max-sm:flex-none max-sm:min-h-11 rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-xs text-text-primary"
          />
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-9 max-sm:min-h-11 max-sm:justify-center max-sm:whitespace-nowrap items-center gap-1.5 rounded-xl bg-brand-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            {t('serviceRequests.submit')}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700" role="alert" data-testid="service-request-error">
          <p>{error}</p>
          {cleanPhoneHref && (
            <a
              href={`tel:${cleanPhoneHref}`}
              data-testid="service-request-call-host"
              className="mt-1 inline-block font-semibold underline underline-offset-2 text-red-800"
            >
              {t('serviceRequests.callHost', { phone: hostPhone ?? '' })}
            </a>
          )}
        </div>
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
                {t(STATUS_LABEL_KEY[item.status])}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
