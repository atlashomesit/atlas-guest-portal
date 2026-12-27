import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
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

  if (loading) {
    return (
      <div className="min-h-[60vh] bg-bg-page px-4 sm:px-6 py-10 pb-28 sm:pb-16 flex items-center justify-center">
        <div
          role="status"
          className="mx-auto max-w-md w-full rounded-2xl border border-border-subtle bg-bg-surface px-6 py-8 shadow-level1 flex flex-col items-center gap-3 text-center"
        >
          <div className="w-8 h-8 border-2 border-border-subtle border-t-brand-primary rounded-full animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <p className="text-sm text-text-secondary">{t('sweep.loadingPage')}</p>
        </div>
      </div>
    );
  }
  if (!page) {
    return (
      <div
        className="min-h-[60vh] bg-bg-page px-4 sm:px-6 py-10 pb-28 sm:pb-16 flex items-center justify-center"
        data-testid="custom-website-page-not-found"
      >
        <div className="mx-auto max-w-md w-full rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8 shadow-level1 text-center space-y-5">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-bg-muted text-primary-dark" aria-hidden="true">
            <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5.586a1 1 0 0 1 .707.293l5.414 5.414a1 1 0 0 1 .293.707V19a2 2 0 0 1-2 2Z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-text-primary">{t('sweep.pageNotFound2')}</h1>
          <div className="flex flex-col sm:flex-row gap-3 justify-center items-stretch pt-1">
            <Link
              to="/"
              data-testid="custom-page-back-home"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-3 text-base font-semibold text-[var(--text-on-cta)] shadow-level1 hover:opacity-95 transition-opacity"
            >
              {t('myBookings.returnHomepage')}
            </Link>
            <Link
              to="/search"
              data-testid="custom-page-browse-stays"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-5 py-3 text-base font-medium text-text-primary hover:bg-bg-muted transition-colors"
            >
              {t('searchPage.browseAllStays')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const description = page.bodyMarkdown
    ? page.bodyMarkdown.replace(/\s+/g, ' ').trim().slice(0, 160)
    : undefined;

  return (
    <div className="min-h-[60vh] bg-bg-page px-4 sm:px-6 py-6 sm:py-10 pb-28 sm:pb-16">
      <article
        className="mx-auto max-w-3xl rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-8 shadow-level1"
        data-testid="custom-website-page"
      >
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
            className="mb-6 h-48 sm:h-64 md:h-80 w-full rounded-xl object-cover shadow-level1"
          />
        )}
        <h1 className="text-2xl sm:text-3xl font-bold text-text-primary break-words">{page.title}</h1>
        {page.isAutoTranslated && (
          <p
            className="mt-3 inline-flex items-center rounded-full border border-border-subtle bg-bg-muted px-3 py-1 text-xs font-medium text-text-secondary"
            data-testid="custom-page-auto-translated"
          >
            {t('sweep.autoTranslated')}
          </p>
        )}
        <div className="mt-6 whitespace-pre-wrap break-words text-base leading-relaxed text-text-secondary">
          {page.bodyMarkdown}
        </div>
        <div className="mt-8 pt-5 border-t border-border-subtle">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary-dark underline underline-offset-2 hover:opacity-80"
          >
            {t('myBookings.returnHomepage')}
          </Link>
        </div>
      </article>
    </div>
  );
};

export default CustomWebsitePage;
