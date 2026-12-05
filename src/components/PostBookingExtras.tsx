import React, { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { clampMin, toEditableInt } from '../utils/numericInput';

interface AddOnItem {
  id: number;
  name: string;
  category?: string;
  price: number;
  description?: string;
}

interface PostBookingExtrasProps {
  bookingId: number;
}

export const PostBookingExtras: React.FC<PostBookingExtrasProps> = ({ bookingId }) => {
  const [addOns, setAddOns] = useState<AddOnItem[]>([]);
  const [selectedQty, setSelectedQty] = useState<Record<number, number | ''>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  useEffect(() => {
    if (!bookingId) return;
    fetch(buildApiUrl(`/api/public/bookings/${bookingId}/extras`), { headers: getApiHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.addOns) setAddOns(data.addOns);
      })
      .catch(() => {});
  }, [bookingId]);

  const handleOrder = async (item: AddOnItem) => {
    const qty = Math.min(20, clampMin(selectedQty[item.id] ?? 1, 1));
    setSubmittingId(item.id);
    setStatusMsg(null);
    try {
      const res = await fetch(buildApiUrl(`/api/public/bookings/${bookingId}/extras`), {
        method: 'POST',
        headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ addOnId: item.id, quantity: qty }),
      });
      if (res.ok) {
        setStatusMsg(`Added ${qty}x ${item.name} (INR ${item.price * qty}) to your reservation.`);
      } else {
        setStatusMsg('Could not add extra. Please try again.');
      }
    } catch {
      setStatusMsg('Could not add extra. Please try again.');
    } finally {
      setSubmittingId(null);
    }
  };

  if (addOns.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm mt-6" data-testid="post-booking-extras">
      <h3 className="text-lg font-semibold text-slate-900 mb-1">Add Meals &amp; Paid Extras</h3>
      <p className="text-sm text-slate-600 mb-4">Pre-order breakfast, meals, or extras before your arrival.</p>
      {statusMsg && (
        <div className="mb-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{statusMsg}</div>
      )}
      <div className="space-y-3">
        {addOns.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3 last:border-b-0">
            <div>
              <div className="font-medium text-slate-900">{item.name}</div>
              {item.description && <div className="text-xs text-slate-500">{item.description}</div>}
              <div className="text-sm font-semibold text-slate-700 mt-0.5">INR {item.price}</div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={20}
                value={selectedQty[item.id] ?? 1}
                onChange={(e) => setSelectedQty((prev) => ({ ...prev, [item.id]: toEditableInt(e.target.value) }))}
                onBlur={() => setSelectedQty((prev) => ({ ...prev, [item.id]: Math.min(20, clampMin(prev[item.id] ?? 1, 1)) }))}
                className="w-14 rounded border border-slate-300 px-2 py-1 text-sm text-center"
              />
              <button
                type="button"
                disabled={submittingId === item.id}
                onClick={() => handleOrder(item)}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {submittingId === item.id ? 'Adding...' : 'Add & Pay'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
