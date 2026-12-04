import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';

interface WebsitePageData {
  id: number;
  slug: string;
  title: string;
  bodyMarkdown: string;
  heroPhotoUrl?: string | null;
}

export const CustomWebsitePage: React.FC<{ tenantSlug?: string; apiBaseUrl?: string }> = ({
  tenantSlug,
  apiBaseUrl = '',
}) => {
  const { pageSlug } = useParams<{ pageSlug: string }>();
  const [page, setPage] = useState<WebsitePageData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const base = apiBaseUrl.replace(/\/+$/, '');
    const qs = new URLSearchParams();
    if (tenantSlug) qs.set('tenantSlug', tenantSlug);
    if (pageSlug) qs.set('pageSlug', pageSlug);

    setLoading(true);
    fetch(`${base}/api/public/website-pages?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setPage(data))
      .finally(() => setLoading(false));
  }, [tenantSlug, pageSlug, apiBaseUrl]);

  if (loading) return <div className="mx-auto max-w-3xl p-8 text-gray-500">Loading page...</div>;
  if (!page) return <div className="mx-auto max-w-3xl p-8 text-gray-600">Page not found.</div>;

  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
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
