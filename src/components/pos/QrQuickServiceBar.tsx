import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/hooks/useTranslation';

export interface QrQuickServiceBarProps {
  tenantSlug: string;
  tableOrRoomLabel: string;
  onServiceCall?: (callType: 'CallServer' | 'AskForWater' | 'RequestBill') => Promise<void> | void;
}

export const QrQuickServiceBar: React.FC<QrQuickServiceBarProps> = ({
  tenantSlug,
  tableOrRoomLabel,
  onServiceCall,
}) => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  const sendCall = async (callType: 'CallServer' | 'AskForWater' | 'RequestBill', label: string) => {
    if (busy) return;
    setBusy(true);
    setIsError(false);
    try {
      if (onServiceCall) {
        await onServiceCall(callType);
      } else {
        const res = await fetch(
          buildApiUrl(`/api/public/qr-menu/${encodeURIComponent(tenantSlug)}/service-call`),
          {
            method: 'POST',
            headers: {
              ...getApiHeaders(tenantSlug),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ tableOrRoomLabel, callType }),
          },
        );
        if (!res.ok) {
          setIsError(true);
          setStatus(t('guestWaveFeatures.serviceCallFailed'));
          return;
        }
      }
      setStatus(t('guestWaveFeatures.serviceCallSent', { action: label, target: tableOrRoomLabel }));
    } catch {
      setIsError(true);
      setStatus(t('guestWaveFeatures.serviceCallFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border-subtle bg-bg-surface p-3.5 shadow-sm space-y-2.5" data-testid="qr-quick-service-bar">
      <div className="text-xs font-semibold text-text-secondary">{t('guestWaveFeatures.needQuickAssistance')}</div>
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void sendCall('CallServer', t('guestWaveFeatures.callServer'))}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-subtle bg-bg-subtle px-2 py-2 text-center text-xs font-semibold leading-tight text-text-primary transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 disabled:opacity-50"
        >
          {t('guestWaveFeatures.callServer')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void sendCall('AskForWater', t('guestWaveFeatures.askForWater'))}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-subtle bg-bg-subtle px-2 py-2 text-center text-xs font-semibold leading-tight text-text-primary transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 disabled:opacity-50"
        >
          {t('guestWaveFeatures.askForWater')}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void sendCall('RequestBill', t('guestWaveFeatures.requestBill'))}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-subtle bg-bg-subtle px-2 py-2 text-center text-xs font-semibold leading-tight text-text-primary transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 disabled:opacity-50"
        >
          {t('guestWaveFeatures.requestBill')}
        </button>
      </div>
      {status && (
        <p role="status" className={isError ? 'text-xs text-rose-700' : 'text-xs text-emerald-700'}>
          {status}
        </p>
      )}
    </div>
  );
};

export default QrQuickServiceBar;
