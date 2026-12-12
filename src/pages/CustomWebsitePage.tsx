import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';
import { useTranslation } from '@/hooks/useTranslation';

interface WebsitePageData {
  id: number;
  slug: string;
  title: string;
  bodyMarkdown: string;
  heroPhotoUrl?: string | null;
  locale?: string;
  isAutoTranslated?: boolean;
}

export const CustomWebsitePage: React.FC<{ tenantSlug?: string; apiBaseUrl?: string }> = ({
  tenantSlug,
  apiBaseUrl = '',
}) => {
  const { pageSlug } = useParams<{ pageSlug: string }>();
  const { language } = useTranslation();
  const activeLocale = language && language !== 'en' ? language : undefined;
  const [page, setPage] = useState<WebsitePageData | null>(null);
  const [loading, setLoading] = useState(true);
  const resolvedSlug = tenantSlug || getTenantContext()?.slug || getTenantSlug() || '';

  useEffect(() => {
    const qs = new URLSearchParams();
    if (resolvedSlug) qs.set('tenantSlug', resolvedSlug);
    if (pageSlug) qs.set('pageSlug', pageSlug);
    if (activeLocale) qs.set('locale', activeLocale);

    const url = apiBaseUrl
      ? `${apiBaseUrl.replace(/\/+$/, '')}/api/public/website-pages?${qs.toString()}`
      : buildApiUrl(`/api/public/website-pages?${qs.toString()}`);

    let cancelled = false;
    setLoading(true);
    fetch(url, { headers: getApiHeaders(resolvedSlug || undefined) })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setPage(data);
      })
      .catch(() => {
        if (!cancelled) setPage(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedSlug, pageSlug, apiBaseUrl, activeLocale]);

  if (loading) return <div className="mx-auto max-w-3xl p-8 text-gray-500">Loading page...</div>;
  if (!page) return <div className="mx-auto max-w-3xl p-8 text-gray-600">Page not found.</div>;

  return (
    <article className="mx-auto max-w-3xl px-4 py-10" data-testid="custom-website-page">
      {page.heroPhotoUrl && (
        <img
          src={page.heroPhotoUrl}
          alt={page.title}
          className="mb-6 h-64 w-full rounded-2xl object-cover shadow"
        />
      )}
      <h1 className="text-3xl font-bold text-gray-900">{page.title}</h1>
      <div className="mt-6 whitespace-pre-wrap text-base leading-relaxed text-gray-700">
        {page.bodyMarkdown}
      </div>
    </article>
  );
};

export default CustomWebsitePage;
