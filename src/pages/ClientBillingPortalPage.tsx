import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import SEO from '@/components/SEO';
import { useTranslation } from '@/i18n';
import { formatCurrency } from '@/utils/formatting';

interface ClientPortalInvoice {
  id: number;
  invoiceNumber: string;
  propertyName?: string | null;
  listingName?: string | null;
  checkinDate: string;
  checkoutDate: string;
  baseAmountInr: number;
  gstAmountInr: number;
  totalAmountInr: number;
  issuedAtUtc: string;
  status: string;
  pdfPath: string;
}

interface ClientPortalCreditNote {
  id: number;
  creditNoteNumber: string;
  totalAmountInr: number;
  reason?: string | null;
  issuedAtUtc: string;
  status: string;
}

interface ClientPortalReceipt {
  id: string;
  receivedAtUtc: string;
  amountInr: number;
  method: string;
  reference?: string | null;
}

interface ClientBillingPortalPayload {
  partyName: string;
  partyType?: string | null;
  partyGstin?: string | null;
  hostBrandName: string;
  hostLogoUrl?: string | null;
  brandColor?: string | null;
  currency: string;
  openBalanceInr: number;
  creditLimitInr?: number | null;
  expiresAtUtc: string;
  invoices: ClientPortalInvoice[];
  creditNotes: ClientPortalCreditNote[];
  receipts: ClientPortalReceipt[];
}

type PortalTab = 'invoices' | 'creditNotes' | 'receipts';

/**
 * BILL-218: Self-service B2B client billing portal (/client-billing/:token) showing party summary,
 * open balance, GST invoices with PDF downloads, credit notes, and payment receipts.
 */
export default function ClientBillingPortalPage() {
  const { t } = useTranslation();
  const { token = '' } = useParams<{ token: string }>();
  const [data, setData] = useState<ClientBillingPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [activeTab, setActiveTab] = useState<PortalTab>('invoices');

  useEffect(() => {
    const cleanToken = token.trim();
    if (!cleanToken) {
      setLoading(false);
      setInvalid(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setInvalid(false);
    fetch(buildApiUrl(`/api/public/client-billing/${encodeURIComponent(cleanToken)}`), {
      headers: { Accept: 'application/json', ...getApiHeaders() },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as ClientBillingPortalPayload;
      })
      .then((payload) => {
        if (cancelled) return;
        if (!payload) {
          setInvalid(true);
          setData(null);
        } else {
          setData(payload);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setInvalid(true);
          setData(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-text-secondary" data-testid="client-billing-loading">
        <SEO title={t('w4d3.clientBillingTitle')} noindex />
        <p>{t('w4d3.clientBillingLoading')}</p>
      </div>
    );
  }

  if (invalid || !data) {
    return (
      <div className="mx-auto max-w-md px-4 py-12" data-testid="client-billing-invalid">
        <SEO title={t('w4d3.clientBillingInvalidTitle')} noindex />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
          <h1 className="text-lg font-semibold">{t('w4d3.clientBillingInvalidTitle')}</h1>
          <p className="mt-2 text-sm text-amber-900">{t('w4d3.clientBillingInvalidBody')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:py-10" data-testid="client-billing-portal">
      <SEO title={`${data.partyName} - ${t('w4d3.clientBillingTitle')}`} noindex />

      <header className="mb-6 rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            {data.hostLogoUrl?.startsWith('https://') && (
              <img
                src={data.hostLogoUrl}
                alt={data.hostBrandName}
                className="mb-2 h-9 max-w-[180px] object-contain"
              />
            )}
            <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{data.hostBrandName}</p>
            <h1 className="mt-0.5 text-xl font-bold text-text-primary" data-testid="client-billing-party-name">
              {data.partyName}
            </h1>
            {data.partyGstin && (
              <p className="mt-0.5 text-xs text-text-secondary tabular-nums">{data.partyGstin}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border-subtle bg-bg-page px-4 py-3">
              <p className="text-xs text-text-muted">{t('w4d3.clientBillingOpenBalance')}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-text-primary" data-testid="client-billing-open-balance">
                {formatCurrency(data.openBalanceInr)}
              </p>
            </div>
            {typeof data.creditLimitInr === 'number' && data.creditLimitInr > 0 && (
              <div className="rounded-xl border border-border-subtle bg-bg-page px-4 py-3">
                <p className="text-xs text-text-muted">{t('w4d3.clientBillingCreditLimit')}</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-text-primary">
                  {formatCurrency(data.creditLimitInr)}
                </p>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label={t('w4d3.clientBillingTitle')}>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'invoices'}
          onClick={() => setActiveTab('invoices')}
          data-testid="client-billing-tab-invoices"
          className={`min-h-[44px] rounded-lg px-4 py-2 text-sm font-semibold ${
            activeTab === 'invoices'
              ? 'bg-brand-primary text-white'
              : 'border border-border-subtle bg-bg-surface text-text-primary'
          }`}
        >
          {t('w4d3.clientBillingInvoicesTab')} ({data.invoices.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'creditNotes'}
          onClick={() => setActiveTab('creditNotes')}
          data-testid="client-billing-tab-credit-notes"
          className={`min-h-[44px] rounded-lg px-4 py-2 text-sm font-semibold ${
            activeTab === 'creditNotes'
              ? 'bg-brand-primary text-white'
              : 'border border-border-subtle bg-bg-surface text-text-primary'
          }`}
        >
          {t('w4d3.clientBillingCreditNotesTab')} ({data.creditNotes.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'receipts'}
          onClick={() => setActiveTab('receipts')}
          data-testid="client-billing-tab-receipts"
          className={`min-h-[44px] rounded-lg px-4 py-2 text-sm font-semibold ${
            activeTab === 'receipts'
              ? 'bg-brand-primary text-white'
              : 'border border-border-subtle bg-bg-surface text-text-primary'
          }`}
        >
          {t('w4d3.clientBillingReceiptsTab')} ({data.receipts.length})
        </button>
      </div>

      {activeTab === 'invoices' && (
        <section className="space-y-3" data-testid="client-billing-invoices-panel">
          {data.invoices.length === 0 ? (
            <p className="rounded-xl border border-border-subtle bg-bg-surface p-5 text-sm text-text-secondary">
              {t('w4d3.clientBillingNoInvoices')}
            </p>
          ) : (
            data.invoices.map((inv) => (
              <div
                key={inv.id}
                data-testid={`client-billing-invoice-${inv.id}`}
                className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-text-primary">{inv.invoiceNumber}</p>
                  <p className="text-xs text-text-secondary">
                    {[inv.propertyName, inv.listingName].filter(Boolean).join(' · ')}
                  </p>
                  <p className="mt-0.5 text-xs text-text-muted tabular-nums">
                    {inv.checkinDate} – {inv.checkoutDate}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-base font-bold tabular-nums text-text-primary">
                    {formatCurrency(inv.totalAmountInr)}
                  </span>
                  <a
                    href={buildApiUrl(inv.pdfPath)}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`client-billing-invoice-pdf-${inv.id}`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-brand-primary px-3.5 py-2 text-xs font-semibold text-brand-primary hover:bg-brand-primary/5"
                  >
                    {t('w4d3.clientBillingDownloadPdf')}
                  </a>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {activeTab === 'creditNotes' && (
        <section className="space-y-3" data-testid="client-billing-credit-notes-panel">
          {data.creditNotes.length === 0 ? (
            <p className="rounded-xl border border-border-subtle bg-bg-surface p-5 text-sm text-text-secondary">
              {t('w4d3.clientBillingNoCreditNotes')}
            </p>
          ) : (
            data.creditNotes.map((cn) => (
              <div
                key={cn.id}
                className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-semibold text-text-primary">{cn.creditNoteNumber}</p>
                  {cn.reason && <p className="text-xs text-text-secondary">{cn.reason}</p>}
                </div>
                <span className="text-base font-bold tabular-nums text-emerald-700">
                  -{formatCurrency(cn.totalAmountInr)}
                </span>
              </div>
            ))
          )}
        </section>
      )}

      {activeTab === 'receipts' && (
        <section className="space-y-3" data-testid="client-billing-receipts-panel">
          {data.receipts.length === 0 ? (
            <p className="rounded-xl border border-border-subtle bg-bg-surface p-5 text-sm text-text-secondary">
              {t('w4d3.clientBillingNoReceipts')}
            </p>
          ) : (
            data.receipts.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-semibold text-text-primary">{rec.method}</p>
                  {rec.reference && <p className="text-xs text-text-secondary">{rec.reference}</p>}
                </div>
                <span className="text-base font-bold tabular-nums text-text-primary">
                  {formatCurrency(rec.amountInr)}
                </span>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}
