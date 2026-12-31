import { useTranslation } from '@/hooks/useTranslation';
export const REVIEW_TOPIC_CHIPS = [
  "wifi",
  "breakfast",
  "parking",
  "hot water",
  "cleanliness",
  "location",
  "staff",
  "pool",
  "view",
] as const;

export type ReviewTopicChip = (typeof REVIEW_TOPIC_CHIPS)[number];

/** REV-166: Badge shown on host-pinned 5-star featured reviews at the top of a listing's public page. */
export function FeaturedReviewBadge({ className = '' }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <span
      data-testid="review-featured-badge"
      className={`inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-amber-900 ${className}`.trim()}
    >
      <span aria-hidden="true">★</span>
      <span>{t('reviews.featuredBadge')}</span>
    </span>
  );
}

type Props = {
  keyword: string;
  topic: string | null;
  onKeywordChange: (value: string) => void;
  onTopicChange: (value: string | null) => void;
};

export default function PublicReviewsSection({ keyword, topic, onKeywordChange, onTopicChange }: Props) {
  const { t } = useTranslation();
  return (
    <div className="mb-4" data-testid="public-reviews-filter">
      <label className="sr-only" htmlFor="review-keyword-search">
        {t('sweep.searchReviews')}
      </label>
      <input
        id="review-keyword-search"
        type="search"
        value={keyword}
        onChange={(e) => onKeywordChange(e.target.value)}
        placeholder={t('sweep.searchReviewsWiFiBreakfast')}
        className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm mb-2 min-h-[44px]"
        data-testid="review-keyword-input"
      />
      <div className="flex flex-wrap gap-2 max-sm:flex-nowrap max-sm:w-0 max-sm:min-w-full max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:p-1 max-sm:pr-8 max-sm:[scrollbar-width:none] max-sm:[mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)]" role="group" aria-label={t('sweep.reviewTopics')}>
        {REVIEW_TOPIC_CHIPS.map((chip) => {
          const active = topic === chip;
          return (
            <button
              key={chip}
              type="button"
              onClick={() => onTopicChange(active ? null : chip)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border min-h-[44px] capitalize max-sm:shrink-0 max-sm:whitespace-nowrap ${
                active ? "bg-brand-primary text-white border-transparent" : "border-border-subtle text-text-secondary"
              }`}
              data-testid={`review-topic-${chip.replace(/\s+/g, "-")}`}
            >
              {chip}
            </button>
          );
        })}
      </div>
    </div>
  );
}