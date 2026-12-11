import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '@/test/settle';
import ReviewSummary, { _clearReviewSummaryCacheForTests } from './ReviewSummary';

const summary = (guestsLove: string | null) => ({
  listingId: 9, reviewCount: 3, sentiment: 'positive', positivePercent: 100, topKeywords: ['clean'], guestsLove,
});

const stub = (body: unknown) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }));

describe('REV-134 What guests love most', () => {
  beforeEach(() => _clearReviewSummaryCacheForTests());
  afterEach(() => vi.unstubAllGlobals());

  it('shows the card on the detail page', async () => {
    stub(summary('Guests often mention the cleanliness.'));
    render(<ReviewSummary listingId={9} showGuestsLove />);
    await settle();
    expect(screen.getByTestId('guests-love-card')).toHaveTextContent('Guests often mention the cleanliness.');
  });

  it('omits the card when nothing qualifies', async () => {
    stub(summary(null));
    render(<ReviewSummary listingId={9} showGuestsLove />);
    await settle();
    expect(screen.getByText('clean')).toBeInTheDocument();
    expect(screen.queryByTestId('guests-love-card')).toBeNull();
  });
});
