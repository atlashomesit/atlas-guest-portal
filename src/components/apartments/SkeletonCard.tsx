/**
 * Skeleton card for search/listing grid while loading.
 * Improves perceived performance per mobile responsiveness spec.
 */
const SkeletonCard = () => (
  <article
    className="flex animate-pulse motion-reduce:animate-none flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface shadow-sm"
    aria-hidden
    data-testid="skeleton-card"
  >
    <div className="h-48 w-full bg-bg-muted" />
    <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
      <div className="h-3 w-1/3 rounded-full bg-bg-muted" />
      <div className="space-y-2">
        <div className="h-5 w-4/5 rounded-md bg-bg-muted" />
        <div className="h-3.5 w-1/2 rounded-md bg-bg-muted" />
      </div>
      <div className="flex flex-wrap gap-1.5 pt-0.5">
        <div className="h-5 w-16 rounded-full bg-bg-muted" />
        <div className="h-5 w-14 rounded-full bg-bg-muted" />
        <div className="h-5 w-20 rounded-full bg-bg-muted" />
      </div>
      <div className="mt-auto flex items-end justify-between gap-4 pt-3 border-t border-border-subtle/60">
        <div className="space-y-1.5">
          <div className="h-6 w-24 rounded-md bg-bg-muted" />
          <div className="h-3 w-16 rounded bg-bg-muted" />
        </div>
        <div className="h-10 w-24 rounded-xl bg-bg-muted" />
      </div>
    </div>
  </article>
);

export default SkeletonCard;
