import React from "react";

export type LoadingShape = "skeleton-card" | "skeleton-grid" | "skeleton-list" | "skeleton-table" | "skeleton-form" | "spinner";

export interface LoadingStateProps {
  kind: LoadingShape;
  count?: number;
  rows?: number;
  message?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  kind,
  count = 6,
  rows = 6,
  message = "Loading…",
}) => {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{message}</span>
      {kind === "skeleton-card" && <SkeletonCards count={count} />}
      {kind === "skeleton-grid" && <SkeletonGrid count={count} />}
      {kind === "skeleton-list" && <SkeletonList count={count} />}
      {kind === "skeleton-table" && <SkeletonTable rows={rows} />}
      {kind === "skeleton-form" && <SkeletonForm />}
      {kind === "spinner" && <Spinner />}
    </div>
  );
};

const SkeletonCards: React.FC<{ count: number }> = ({ count }) => (
  <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
    {Array.from({ length: count }).map((_, i) => (
      <article
        key={i}
        className="flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface shadow-sm"
        aria-hidden
      >
        <div className="atlas-shimmer motion-reduce:animate-none h-48 w-full" />
        <div className="flex flex-1 flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 space-y-2">
              <div className="atlas-shimmer motion-reduce:animate-none h-6 w-3/4 rounded-md" />
              <div className="atlas-shimmer motion-reduce:animate-none h-4 w-1/2 rounded-md" />
            </div>
            <div className="atlas-shimmer motion-reduce:animate-none h-6 w-20 rounded-full" />
          </div>
          <div className="flex items-center justify-between gap-4 tabular-nums">
            <div className="space-y-1.5">
              <div className="atlas-shimmer motion-reduce:animate-none h-7 w-24 rounded-md" />
              <div className="atlas-shimmer motion-reduce:animate-none h-3.5 w-16 rounded" />
            </div>
            <div className="atlas-shimmer motion-reduce:animate-none h-10 w-28 rounded-xl" />
          </div>
        </div>
      </article>
    ))}
  </div>
);

const SkeletonGrid: React.FC<{ count: number }> = ({ count }) => (
  <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="rounded-xl border border-border-subtle bg-bg-surface overflow-hidden" aria-hidden>
        <div className="atlas-shimmer motion-reduce:animate-none h-32" />
        <div className="p-3 space-y-2">
          <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded" />
          <div className="atlas-shimmer motion-reduce:animate-none h-3 rounded w-2/3" />
        </div>
      </div>
    ))}
  </div>
);

const SkeletonList: React.FC<{ count: number }> = ({ count }) => (
  <div className="space-y-3">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="flex gap-4 p-4 border border-border-subtle rounded-xl bg-bg-surface" aria-hidden>
        <div className="atlas-shimmer motion-reduce:animate-none w-20 h-20 rounded-lg flex-shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-3/4" />
          <div className="atlas-shimmer motion-reduce:animate-none h-3 rounded w-1/2" />
          <div className="atlas-shimmer motion-reduce:animate-none h-3 rounded w-2/3" />
        </div>
      </div>
    ))}
  </div>
);

const SkeletonTable: React.FC<{ rows: number }> = ({ rows }) => (
  <div className="overflow-hidden rounded-xl border border-border-subtle bg-bg-surface">
    <div className="bg-bg-subtle p-4 flex gap-4" aria-hidden>
      <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-1/4" />
      <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-1/4" />
      <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-1/4" />
      <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-1/4" />
    </div>
    <div className="divide-y divide-border-subtle">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="p-4 flex gap-4">
          <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-1/4" />
          <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-1/4" />
          <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-1/4" />
          <div className="atlas-shimmer motion-reduce:animate-none h-4 rounded w-1/4" />
        </div>
      ))}
    </div>
  </div>
);

const SkeletonForm: React.FC = () => (
  <div className="space-y-6" aria-hidden>
    {Array.from({ length: 3 }).map((_, i) => (
      <div key={i} className="space-y-2">
        <div className="atlas-shimmer motion-reduce:animate-none h-4 w-32 rounded" />
        <div className="atlas-shimmer motion-reduce:animate-none h-11 w-full rounded-xl" />
      </div>
    ))}
    <div className="flex gap-3">
      <div className="atlas-shimmer motion-reduce:animate-none h-11 w-32 rounded-xl" />
      <div className="atlas-shimmer motion-reduce:animate-none h-11 w-32 rounded-xl" />
    </div>
  </div>
);

const Spinner: React.FC = () => (
  <div className="flex items-center justify-center min-h-48" aria-hidden>
    <div className="w-12 h-12 border-4 border-border-subtle border-t-cta-primary rounded-full animate-spin" />
  </div>
);

export default LoadingState;
