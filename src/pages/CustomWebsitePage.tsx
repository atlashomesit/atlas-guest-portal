import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';
import { useTranslation } from '@/hooks/useTranslation';
import SEO from '@/components/SEO';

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
  const { slug, pageSlug } = useParams<{ slug?: string; pageSlug?: string }>();
  const effectivePageSlug = (slug || pageSlug || '').trim();
  const { t, language } = useTranslation();
  const activeLocale = language && language !== 'en' ? language : undefined;
  const [page, setPage] = useState<WebsitePageData | null>(null);
  const [heroFailed, setHeroFailed] = useState(false);
  const [loading, setLoading] = useState(Boolean(effectivePageSlug));
  const resolvedSlug = tenantSlug || getTenantContext()?.slug || getTenantSlug() || '';

  useEffect(() => {
    setHeroFailed(false);
  }, [page?.heroPhotoUrl]);

  useEffect(() => {
    if (!effectivePageSlug) {
      setPage(null);
      setLoading(false);
      return;
    }

    const qs = new URLSearchParams();
    if (resolvedSlug) qs.set('tenantSlug', resolvedSlug);
    qs.set('pageSlug', effectivePageSlug);
    if (activeLocale) qs.set('locale', activeLocale);

    const url = apiBaseUrl
      ? `${apiBaseUrl.replace(/\/+$/, '')}/api/public/website-pages?${qs.toString()}`
      : buildApiUrl(`/api/public/website-pages?${qs.toString()}`);

    let cancelled = false;
    setLoading(true);
    fetch(url, { headers: getApiHeaders(resolvedSlug || undefined) })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (
          !data ||
          Array.isArray(data) ||
          typeof data !== 'object' ||
          typeof (data as Partial<WebsitePageData>).title !== 'string' ||
          !(data as Partial<WebsitePageData>).title?.trim()
        ) {
          setPage(null);
          return;
        }
        setPage(data as WebsitePageData);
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
  }, [resolvedSlug, effectivePageSlug, apiBaseUrl, activeLocale]);

  if (loading) return <div role="status" className="mx-auto max-w-3xl p-8 text-gray-500">{t('sweep.loadingPage')}</div>;
  if (!page) return <div className="mx-auto max-w-3xl p-8 text-gray-600">{t('sweep.pageNotFound2')}</div>;

  const description = page.bodyMarkdown
    ? page.bodyMarkdown.replace(/\s+/g, ' ').trim().slice(0, 160)
    : undefined;

  return (
    <article className="mx-auto max-w-3xl px-4 py-10" data-testid="custom-website-page">
      <SEO
        title={page.title}
        description={description}
        image={page.heroPhotoUrl || undefined}
      />
      {page.heroPhotoUrl && !heroFailed && (
        <img
          src={page.heroPhotoUrl}
          alt={page.title}
          onError={() => setHeroFailed(true)}
          className="mb-6 h-64 w-full rounded-2xl object-cover shadow"
        />
      )}
      <h1 className="text-3xl font-bold text-gray-900">{page.title}</h1>
      {page.isAutoTranslated && (
        <p
          className="mt-2 inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600"
          data-testid="custom-page-auto-translated"
        >
          {t('sweep.autoTranslated')}
        </p>
      )}
      <div className="mt-6 whitespace-pre-wrap text-base leading-relaxed text-gray-700">
        {page.bodyMarkdown}
      </div>
    </article>
  );
};

export default CustomWebsitePage;
