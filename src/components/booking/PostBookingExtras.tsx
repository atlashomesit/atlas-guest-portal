import React, { useEffect, useState } from 'react';
import { clampMin, toEditableInt } from '../../utils/numericInput';

interface AddOnItem {
  id: number;
  name: string;
  description?: string | null;
  price: number;
  category?: string | null;
}

interface PurchasedAddOn {
  id: number;
  addOnServiceId: number;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

interface PostBookingExtrasProps {
  bookingId: number;
  apiBaseUrl?: string;
}

export const PostBookingExtras: React.FC<PostBookingExtrasProps> = ({
  bookingId,
  apiBaseUrl = '',
}) => {
  const [available, setAvailable] = useState<AddOnItem[]>([]);
  const [purchased, setPurchased] = useState<PurchasedAddOn[]>([]);
  const [quantities, setQuantities] = useState<Record<number, number | ''>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const base = apiBaseUrl.replace(/\/+$/, '');

  const loadExtras = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${base}/api/public/bookings/${bookingId}/extras`);
      if (res.ok) {
        const data = await res.json();
        setAvailable(data.available || []);
        setPurchased(data.purchased || []);
      }
    } catch {
      // Offline / network errors must not surface as unhandled rejections
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (bookingId > 0) {
      void loadExtras();
    }
  }, [bookingId]);

  const handlePurchase = async () => {
    const items = Object.entries(quantities)
      .map(([id, rawQty]) => [id, clampMin(rawQty, 0)] as const)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => ({ addOnServiceId: Number(id), quantity: Math.min(20, qty) }));

    if (items.length === 0) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const res = await fetch(`${base}/api/public/bookings/${bookingId}/extras`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, paymentMethod: 'Online' }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessage(`Added extras worth INR ${data.addedTotal}.`);
        setQuantities({});
        await loadExtras();
      } else {
        setMessage('Could not add extras. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="p-4 text-sm text-gray-500">Loading extras...</div>;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <h3 className="text-lg font-semibold text-gray-900">Add Extras & Meals Before Arrival</h3>
      {purchased.length > 0 && (
        <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          <div className="font-medium">Already added to your stay:</div>
          <ul className="mt-1 list-disc pl-5">
            {purchased.map((p) => (
              <li key={p.id}>
                {p.name} x{p.quantity} (INR {p.totalPrice})
              </li>
            ))}
          </ul>
        </div>
      )}

      {available.length > 0 ? (
        <div className="mt-4 space-y-3">
          {available.map((item) => (
            <div key={item.id} className="flex items-center justify-between border-b pb-2">
              <div>
                <div className="font-medium text-gray-800">{item.name}</div>
                {item.description && <div className="text-xs text-gray-500">{item.description}</div>}
                <div className="text-xs font-semibold text-gray-700">INR {item.price}</div>
              </div>
              <input
                type="number"
                min={0}
                max={20}
                aria-label={`Quantity for ${item.name}`}
                value={quantities[item.id] ?? 0}
                onChange={(e) =>
                  setQuantities((prev) => ({ ...prev, [item.id]: toEditableInt(e.target.value) }))
                }
                onBlur={() =>
                  setQuantities((prev) => ({ ...prev, [item.id]: Math.min(20, clampMin(prev[item.id] ?? 0, 0)) }))
                }
                className="w-16 rounded border px-2 py-1 text-center text-sm"
              />
            </div>
          ))}
          <button
            type="button"
            disabled={submitting}
            onClick={handlePurchase}
            className="mt-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {submitting ? 'Processing...' : 'Pay & Add Extras'}
          </button>
        </div>
      ) : (
        <p className="mt-2 text-sm text-gray-500">No additional extras available right now.</p>
      )}
      {message && <p className="mt-2 text-sm font-medium text-emerald-700">{message}</p>}
    </div>
  );
};

export default PostBookingExtras;
