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

type Props = {
  keyword: string;
  topic: string | null;
  onKeywordChange: (value: string) => void;
  onTopicChange: (value: string | null) => void;
};

export default function PublicReviewsSection({ keyword, topic, onKeywordChange, onTopicChange }: Props) {
  return (
    <div className="mb-4" data-testid="public-reviews-filter">
      <label className="sr-only" htmlFor="review-keyword-search">
        Search reviews
      </label>
      <input
        id="review-keyword-search"
        type="search"
        value={keyword}
        onChange={(e) => onKeywordChange(e.target.value)}
        placeholder="Search reviews (Wi-Fi, breakfast…)"
        className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm mb-2 min-h-[44px]"
        data-testid="review-keyword-input"
      />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Review topics">
        {REVIEW_TOPIC_CHIPS.map((chip) => {
          const active = topic === chip;
          return (
            <button
              key={chip}
              type="button"
              onClick={() => onTopicChange(active ? null : chip)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border min-h-[36px] capitalize ${
                active ? "bg-bg-inverse text-text-inverse border-transparent" : "border-border-subtle text-text-secondary"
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