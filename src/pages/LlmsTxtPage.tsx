import React, { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantBrandName } from '@/tenant/displayBrand';
import { getContactEmail, getContactPhone } from '@/config/contact';
import { buildHomeUnitPath, getPropertySlug } from '@/utils/navigation';

interface PlainListing {
  id: number;
  name?: string;
  propertyName?: string;
  type?: string;
  maxGuests?: number;
  baseNightlyRate?: number;
  city?: string;
}

/**
 * BNB-060: Plain-text llms.txt / AI-readable overview page for the host's website.
 * Exposes structured brand info, contact details, and live listings in Markdown/plain text
 * for AI assistants and LLM crawlers at /llms.txt and /ai-info.
 */
export const LlmsTxtPage: React.FC = () => {
  const [listings, setListings] = useState<PlainListing[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(buildApiUrl('/listings'), { headers: getApiHeaders() })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (cancelled) return;
        const rows = Array.isArray(data)
          ? data
          : Array.isArray(data?.items)
            ? data.items
            : Array.isArray(data?.listings)
              ? data.listings
              : [];
        setListings(rows);
      })
      .catch(() => {
        if (!cancelled) setListings([]);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const tenant = getTenantContext();
  const brandName = getTenantBrandName();
  const phone = getContactPhone('business');
  const email = getContactEmail();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const addr = tenant?.legalContactPack;
  const addressLine = addr
    ? [addr.registeredAddress, addr.city, addr.state, addr.pincode].filter(Boolean).join(', ')
    : '';

  const lines: string[] = [
    `# ${brandName}`,
    '',
    `> Direct booking website for ${brandName}. Book directly for live availability, instant confirmation, and best-rate pricing.`,
    '',
    '## Contact & Location',
    `- Website: ${origin || '/'}`,
    ...(phone ? [`- Phone: +91${phone}`] : []),
    ...(email ? [`- Email: ${email}`] : []),
    ...(addressLine ? [`- Address: ${addressLine}`] : []),
    '',
    '## Rooms & Properties',
  ];

  if (!loaded) {
    lines.push('- Loading live availability...');
  } else if (listings.length === 0) {
    lines.push(`- View all available rooms at ${origin || ''}/`);
  } else {
    for (const l of listings) {
      const title = l.name || l.propertyName || `Room #${l.id}`;
      const slug = getPropertySlug({ property_name: l.propertyName, name: l.name, id: l.id });
      const path = buildHomeUnitPath(slug, l.id);
      const details: string[] = [];
      if (l.type) details.push(l.type);
      if (l.maxGuests) details.push(`up to ${l.maxGuests} guests`);
      if (l.baseNightlyRate && l.baseNightlyRate > 0) details.push(`from INR ${l.baseNightlyRate}/night`);
      if (l.city) details.push(l.city);
      lines.push(`- [${title}](${origin}${path})${details.length > 0 ? `: ${details.join(' · ')}` : ''}`);
    }
  }

  lines.push(
    '',
    '## Booking & Policies',
    `- Direct booking & live rates: ${origin || ''}/`,
    `- Policies & house rules: ${origin || ''}/policies`,
    `- Frequently asked questions: ${origin || ''}/faq`,
    '- GST invoices: Available from the host upon request where applicable.',
  );

  return (
    <section className="min-h-[60vh] bg-bg-primary px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-3xl space-y-4">
        <h1 className="text-2xl sm:text-3xl font-bold text-text-primary">{brandName}</h1>
        <pre
          data-testid="llms-txt-content"
          className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] overflow-x-auto max-w-full font-mono text-xs sm:text-sm leading-relaxed text-text-primary bg-bg-surface border border-border-subtle shadow-level1 rounded-2xl p-4 sm:p-6"
        >
          {lines.join('\n')}
        </pre>
      </div>
    </section>
  );
};

export default LlmsTxtPage;
