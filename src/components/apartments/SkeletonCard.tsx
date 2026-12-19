/**
 * Skeleton card for search/listing grid while loading.
 * Uses GPU-composited directional shimmer (.atlas-shimmer) matched to listing card geometry.
 */
const SkeletonCard = () => (
  <article
    className="flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface shadow-sm"
    aria-hidden
    data-testid="skeleton-card"
  >
    <div className="atlas-shimmer motion-reduce:animate-none aspect-[4/3] w-full sm:aspect-auto sm:h-48" />
    <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
      <div className="atlas-shimmer motion-reduce:animate-none h-3 w-1/3 rounded-full" />
      <div className="space-y-2">
        <div className="atlas-shimmer motion-reduce:animate-none h-5 w-4/5 rounded-md" />
        <div className="atlas-shimmer motion-reduce:animate-none h-3.5 w-1/2 rounded-md" />
      </div>
      <div className="flex flex-wrap gap-1.5 pt-0.5">
        <div className="atlas-shimmer motion-reduce:animate-none h-5 w-16 rounded-full" />
        <div className="atlas-shimmer motion-reduce:animate-none h-5 w-14 rounded-full" />
        <div className="atlas-shimmer motion-reduce:animate-none h-5 w-20 rounded-full" />
      </div>
      <div className="mt-auto flex items-end justify-between gap-4 pt-3 border-t border-border-subtle/60">
        <div className="space-y-1.5 tabular-nums">
          <div className="atlas-shimmer motion-reduce:animate-none h-6 w-24 rounded-md" />
          <div className="atlas-shimmer motion-reduce:animate-none h-3 w-16 rounded" />
        </div>
        <div className="atlas-shimmer motion-reduce:animate-none h-10 w-24 rounded-xl" />
      </div>
    </div>
  </article>
);

export default SkeletonCard;
