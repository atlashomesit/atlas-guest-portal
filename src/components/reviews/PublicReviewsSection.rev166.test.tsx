import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FeaturedReviewBadge } from './PublicReviewsSection';
import { mergeListingAndExternalReviews } from '@/components/property/reviewMerge';
import { applyReviewFilterSort } from '@/components/property/ReviewFilterSort';
import { filterQualifyingReviews } from '@/pages/ReviewsWidgetEmbedPage';

describe('REV-166 — Featured 5-star pinned reviews badge & sort order', () => {
  it('renders a clean Featured badge tag via i18n', () => {
    render(<FeaturedReviewBadge />);
    const badge = screen.getByTestId('review-featured-badge');
    expect(badge).toHaveTextContent('Featured');
  });

  it('sorts host-pinned 5-star native and external reviews ahead of newer non-pinned reviews and rejects sub-5-star pinning', () => {
    const merged = mergeListingAndExternalReviews(
      [
        {
          id: 10,
          guestName: 'Asha',
          rating: 5,
          body: 'Newest regular review',
          createdAt: '2026-12-18T10:00:00.000Z',
        },
        {
          id: 11,
          guestName: 'Meera',
          rating: 5,
          body: 'Pinned standout 5-star stay',
          createdAt: '2026-08-01T10:00:00.000Z',
          isPinned: true,
          isFeatured: true,
        },
        {
          id: 12,
          guestName: 'Rohan',
          rating: 4,
          body: 'Four-star review must never be marked featured',
          createdAt: '2026-12-17T10:00:00.000Z',
          isPinned: true,
          isFeatured: true,
        },
      ],
      [
        {
          guestName: 'Priya',
          rating: 5,
          body: 'Pinned Airbnb 5-star stay',
          reviewDate: '2026-09-15',
          source: 'Airbnb',
          isPinned: true,
          isFeatured: true,
        },
      ],
    );

    expect(merged.map((r) => r.guestName)).toEqual(['Priya', 'Meera', 'Asha', 'Rohan']);
    expect(merged[0].isFeatured).toBe(true);
    expect(merged[1].isFeatured).toBe(true);
    expect(merged[2].isFeatured).toBe(false);
    expect(merged[3].isFeatured).toBe(false);
  });

  it('keeps featured reviews pinned at the top in applyReviewFilterSort under both recent and highest sorts', () => {
    const rows = [
      { id: 1, rating: 5, createdAt: '2026-12-18T00:00:00Z', isFeatured: false },
      { id: 2, rating: 5, createdAt: '2026-05-01T00:00:00Z', isFeatured: true, isPinned: true },
      { id: 3, rating: 4, createdAt: '2026-12-19T00:00:00Z', isFeatured: false },
    ];

    expect(applyReviewFilterSort(rows, { starFilter: null, sort: 'recent' }).map((r) => r.id)).toEqual([2, 3, 1]);
    expect(applyReviewFilterSort(rows, { starFilter: null, sort: 'highest' }).map((r) => r.id)).toEqual([2, 1, 3]);
    expect(applyReviewFilterSort(rows, { starFilter: 5, sort: 'recent' }).map((r) => r.id)).toEqual([2, 1]);
  });

  it('sorts pinned 5-star reviews first in embed reviews widget helper', () => {
    const filtered = filterQualifyingReviews([
      { id: 1, rating: 5, comment: 'Regular', isFeatured: false },
      { id: 2, rating: 5, comment: 'Pinned best', isPinned: true, isFeatured: true },
      { id: 3, rating: 4, comment: '4-star', isPinned: true },
    ]);
    expect(filtered.map((r) => r.id)).toEqual([2, 1, 3]);
  });
});
