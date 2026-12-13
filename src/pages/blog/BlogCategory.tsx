import { useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import SEO from "../../components/SEO";
import { getLocalizedBlogPosts, BlogCategory as BlogCategoryType } from "../../data/blogPosts";
import { getTenantBrandName } from "../../tenant/displayBrand";
import BlogPostPage from "./BlogPostPage";
import { useTranslation } from '@/hooks/useTranslation';

const BlogCategory = () => {
  const { t } = useTranslation();
  const brandName = getTenantBrandName();
  const posts = useMemo(() => getLocalizedBlogPosts(brandName), [brandName]);

  const categoryMeta: Record<BlogCategoryType, { title: string; description: string; label: string }> = {
    "guest-guides": {
      title: t('sweep.guestGuides', { brandName }),
      description: t('sweep.destinationTipsAndStayGuidanceFor', { brandName }),
      label: t('sweep.guestGuides2'),
    },
    "hospitality-tech": {
      title: t('sweep.hospitalityTechAi', { brandName }),
      description: t('sweep.technologyUpdatesAndAutomationPowering', { brandName }),
      label: t('sweep.hospitalityTechAi2'),
    },
  };

  const isValidCategory = (value: string | undefined): value is BlogCategoryType => {
    return Boolean(value && value in categoryMeta);
  };

  const { category } = useParams();
  // TASK-4307: /blog/:category and the canonical /blog/:slug share the same single-segment
  // route. When the segment isn't a known category, treat it as an article slug and render
  // the post — otherwise "Read more" (which links to /blog/<slug>) looped back to a listing.
  if (!isValidCategory(category) && posts.some((p) => p.slug === category)) {
    return <BlogPostPage />;
  }
  const safeCategory: BlogCategoryType = isValidCategory(category) ? category : "guest-guides";
  const meta = categoryMeta[safeCategory];
  const filtered = posts.filter((post) => post.category === safeCategory);

  return (
    <div className="px-4 md:px-10 lg:px-20 py-24 bg-bg-muted min-h-screen">
      <SEO title={meta.title} description={meta.description} />
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="space-y-3">
          <p className="uppercase tracking-[0.2em] text-primary font-semibold">{brandName}</p>
          <h1 className="text-4xl font-bold text-text-primary">{meta.label}</h1>
          <p className="text-lg text-text-muted">{meta.description}</p>
        </div>

        <div className="flex gap-3 flex-wrap">
          <Link to="/blog" className="btn-chip">{t('sweep.allPosts')}</Link>
          <Link to="/blog/guest-guides" className={`btn-chip ${safeCategory === "guest-guides" ? "btn-chip--active" : ""}`}>
            {t('sweep.guestGuides2')}
          </Link>
          <Link to="/blog/hospitality-tech" className={`btn-chip ${safeCategory === "hospitality-tech" ? "btn-chip--active" : ""}`}>
            {t('sweep.hospitalityTechAi2')}
          </Link>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {filtered.map((post) => (
            <Link key={post.id} to={`/blog/${post.slug}`} className="bg-bg-surface p-5 rounded-2xl border border-border-subtle shadow-level1 hover:shadow-level2 transition">
              {post.featuredImage && (
                <img
                  src={post.featuredImage}
                  alt={post.title}
                  className="w-full h-40 object-cover rounded-xl mb-4"
                  loading="lazy"
                />
              )}
              <h2 className="text-xl font-semibold text-text-primary">{post.title}</h2>
              <p className="text-text-muted mt-2">{post.excerpt}</p>
              <span className="text-primary font-semibold mt-3 inline-flex">{t('propertyDetails.readMore')}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};

export default BlogCategory;
