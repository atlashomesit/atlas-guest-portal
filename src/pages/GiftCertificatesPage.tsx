import React, { useState } from "react";
import { api } from "../api/client";

interface PurchasedGiftCertificate {
  code: string;
  amount: number;
  recipientName: string;
  recipientEmail: string;
  expiresOn?: string | null;
}

/**
 * BNB-071: Public guest-facing page to purchase a stay gift certificate online.
 * Calls POST /api/gift-certificates/purchase which issues the code and emails the recipient.
 */
export default function GiftCertificatesPage() {
  const [amount, setAmount] = useState("5000");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [purchaserName, setPurchaserName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purchased, setPurchased] = useState<PurchasedGiftCertificate | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Please enter a valid positive amount.");
      return;
    }
    if (!recipientEmail.trim()) {
      setError("Recipient email is required.");
      return;
    }

    setBusy(true);
    try {
      const { data } = await api.post<PurchasedGiftCertificate>("/api/gift-certificates/purchase", {
        tenantId: 1,
        amount: numericAmount,
        recipientName: recipientName.trim() || "Guest",
        recipientEmail: recipientEmail.trim(),
        purchaserName: purchaserName.trim() || null,
      });
      setPurchased(data);
    } catch {
      setError("Could not complete gift certificate purchase. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-lg px-4 py-8" data-testid="gift-certificates-page">
      <h1 className="text-2xl font-bold text-gray-900">Gift a Stay</h1>
      <p className="mt-1 text-sm text-gray-600">
        Send a digital gift certificate by email. Your recipient can redeem it toward any booking.
      </p>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      {purchased ? (
        <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5" data-testid="gift-certificate-confirmation">
          <h2 className="text-lg font-semibold text-emerald-900">Gift Certificate Sent!</h2>
          <p className="mt-1 text-sm text-emerald-800">
            We emailed a ₹{purchased.amount} gift certificate to <strong>{purchased.recipientEmail}</strong>.
          </p>
          <p className="mt-2 text-sm font-mono font-semibold text-emerald-950">
            Code: {purchased.code}
          </p>
          <button
            type="button"
            className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            onClick={() => {
              setPurchased(null);
              setRecipientName("");
              setRecipientEmail("");
            }}
          >
            Buy Another
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="gc-amount" className="block text-sm font-medium text-gray-700">
              Amount (₹)
            </label>
            <input
              id="gc-amount"
              type="number"
              min="100"
              step="100"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="gc-recipient-name" className="block text-sm font-medium text-gray-700">
              Recipient Name
            </label>
            <input
              id="gc-recipient-name"
              type="text"
              required
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              placeholder="e.g. Ananya Rao"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="gc-recipient-email" className="block text-sm font-medium text-gray-700">
              Recipient Email
            </label>
            <input
              id="gc-recipient-email"
              type="email"
              required
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="ananya@example.com"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="gc-purchaser-name" className="block text-sm font-medium text-gray-700">
              Your Name (optional)
            </label>
            <input
              id="gc-purchaser-name"
              type="text"
              value={purchaserName}
              onChange={(e) => setPurchaserName(e.target.value)}
              placeholder="Your name"
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {busy ? "Sending..." : "Purchase & Email Gift Certificate"}
          </button>
        </form>
      )}
    </main>
  );
}
