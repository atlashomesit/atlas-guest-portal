import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { useTranslation } from '@/hooks/useTranslation';

interface CustomPageData {
  slug: string;
  title: string;
  content: string;
}

export const CustomPage: React.FC = () => {
  const { t } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<CustomPageData | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) return;
    fetch(buildApiUrl(`/api/public/pages/${encodeURIComponent(slug)}`), { headers: getApiHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.title) setPage(data);
        else setNotFound(true);
      })
      .catch(() => setNotFound(true));
  }, [slug]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold text-slate-900">{t('sweep.pageNotFound')}</h1>
      </div>
    );
  }

  if (!page) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center text-slate-500">Loading...</div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-bold text-slate-900 mb-6">{page.title}</h1>
      <div className="prose prose-slate max-w-none whitespace-pre-wrap text-slate-700">{page.content}</div>
    </div>
  );
};

export default CustomPage;
