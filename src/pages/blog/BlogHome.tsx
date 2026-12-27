import { useMemo } from "react";
import { Link } from "react-router-dom";
import SEO from "../../components/SEO";
import { getLocalizedBlogPosts } from "../../data/blogPosts";
import { getSiteBrandName } from "../../tenant/displayBrand";
import { useTranslation } from '@/hooks/useTranslation';

const BlogHome = () => {
  const { t } = useTranslation();
  const brandName = getSiteBrandName();
  const posts = useMemo(() => getLocalizedBlogPosts(brandName), [brandName]);
  return (
    <div className="px-4 md:px-10 lg:px-20 py-8 sm:py-14 lg:py-20 bg-bg-muted min-h-screen">
      <SEO
        title={t('sweep.blog', { brandName })}
        description={`Guest guides, hospitality technology, and updates from ${brandName}.`}
      />
      <div className="max-w-5xl mx-auto space-y-6 sm:space-y-8">
        <div className="space-y-2.5 sm:space-y-3">
          <p className="uppercase tracking-[0.2em] text-primary-dark font-semibold text-sm">{brandName}</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-text-primary">{t('sweep.blog2')}</h1>
          <p className="text-base sm:text-lg text-text-muted">{t('sweep.exploreTravelTipsGuestGuidesAnd', { brandName })}</p>
        </div>

        <div className="flex gap-3 flex-wrap">
          <Link to="/blog/guest-guides" className="btn-chip min-h-[44px]">
            {t('sweep.guestGuides2')}
          </Link>
          <Link to="/blog/hospitality-tech" className="btn-chip min-h-[44px]">
            {t('sweep.hospitalityTechAi2')}
          </Link>
        </div>

        <div className="grid md:grid-cols-2 gap-5 sm:gap-6">
          {posts.map((post) => (
            <Link
              key={post.id}
              to={`/blog/${post.slug}`}
              className="block bg-bg-surface p-5 rounded-2xl border border-border-subtle shadow-level1 hover:shadow-level2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-primary"
            >
              {post.featuredImage && (
                <img
                  src={post.featuredImage}
                  alt={post.title}
                  className="w-full h-40 object-cover rounded-xl mb-4"
                  loading="lazy"
                />
              )}
              <p className="text-xs sm:text-sm uppercase tracking-[0.18em] text-primary-dark font-semibold">
                {post.category === "guest-guides" ? "Guest Guides" : "Hospitality Tech & AI"}
              </p>
              <h2 className="text-xl font-semibold text-text-primary mt-2">{post.title}</h2>
              <p className="text-text-muted mt-2">{post.excerpt}</p>
              <span className="text-primary-dark font-semibold mt-3 inline-flex">{t('propertyDetails.readMore')}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};

export default BlogHome;
