import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api/client";

interface CustomPageDto {
  slug: string;
  title: string;
  body: string;
}

/**
 * BNB-073: Renders host-authored custom website pages at /p/:slug.
 */
export default function CustomWebsitePage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState<CustomPageDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    api
      .get<CustomPageDto>("/api/public/bnb/custom-pages", {
        params: { tenantId: 1, slug },
      })
      .then((res) => {
        if (active) setPage(res.data);
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-sm text-gray-500">Loading page...</p>
      </main>
    );
  }

  if (notFound || !page) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-xl font-semibold text-gray-900">Page not found</h1>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10" data-testid="custom-website-page">
      <h1 className="text-2xl font-bold text-gray-900">{page.title}</h1>
      <div className="mt-4 whitespace-pre-line text-base leading-relaxed text-gray-700">
        {page.body}
      </div>
    </main>
  );
}
