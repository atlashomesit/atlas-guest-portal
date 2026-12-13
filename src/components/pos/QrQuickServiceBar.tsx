import React, { useState } from 'react';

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
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sendCall = async (callType: 'CallServer' | 'AskForWater' | 'RequestBill', label: string) => {
    if (busy) return;
    setBusy(true);
    try {
      if (onServiceCall) {
        await onServiceCall(callType);
      } else {
        await fetch(`/api/public/qr-menu/${encodeURIComponent(tenantSlug)}/service-call`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tableOrRoomLabel, callType }),
        });
      }
      setStatus(`${label} sent for ${tableOrRoomLabel}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2" data-testid="qr-quick-service-bar">
      <div className="text-xs font-semibold text-slate-700">Need quick assistance?</div>
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => sendCall('CallServer', 'Call Server')}
          className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-900"
        >
          Call Server
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => sendCall('AskForWater', 'Ask for Water')}
          className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-900"
        >
          Ask for Water
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => sendCall('RequestBill', 'Request Bill')}
          className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs font-medium text-slate-900"
        >
          Request Bill
        </button>
      </div>
      {status && <p className="text-xs text-emerald-700">{status}</p>}
    </div>
  );
};

export default QrQuickServiceBar;
