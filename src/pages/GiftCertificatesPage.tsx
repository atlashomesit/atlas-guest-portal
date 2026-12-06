import React from "react";

/**
 * BNB-071: gift certificates cannot be bought online yet. The old form posted to a public endpoint that issued a
 * certificate with no payment, so it is switched off; hosts issue certificates from the admin portal.
 */
export default function GiftCertificatesPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-8" data-testid="gift-certificates-page">
      <h1 className="text-2xl font-bold text-gray-900">Gift a Stay</h1>
      <div
        className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
        role="status"
        data-testid="gift-certificates-unavailable"
      >
        Gift certificates can't be bought online yet. Please ask the host.
      </div>
    </main>
  );
}
