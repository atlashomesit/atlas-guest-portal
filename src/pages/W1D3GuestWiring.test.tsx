import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ReviewSubmitPage from './ReviewSubmitPage';
import { useHostelSkipGuestCount } from '../hooks/useHostelSkipGuestCount';

vi.mock('../components/SEO', () => ({ default: () => null }));

function HostelSettingProbe({ propertyId }: { propertyId?: number }) {
  const skip = useHostelSkipGuestCount(propertyId);
  return <div data-testid="skip-probe">{skip ? 'skip-enabled' : 'skip-disabled'}</div>;
}

describe('W1-D3 Guest Portal Post-Ship Wiring (HSL-130 & REV-163)', () => {
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = origFetch;
  });

  it('HSL-130: useHostelSkipGuestCount reads public hostel booking engine setting', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ propertyId: 5, skipGuestCountInInitialSearch: true }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<HostelSettingProbe propertyId={5} />);

    await waitFor(() => {
      expect(screen.getByTestId('skip-probe').textContent).toBe('skip-enabled');
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/public/hostel/properties/5/booking-engine-settings'),
      expect.any(Object),
    );
  });

  it('REV-163: ReviewSubmitPage evaluates conditional survey questions on rating selection', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/reviews/check/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            bookingId: 99,
            guestName: 'Meera',
            propertyName: 'Goa Villa',
            listingName: 'Suite 1',
            listingId: 12,
            checkedOut: true,
            alreadyReviewed: false,
            checkoutDate: '2026-12-10',
            bookingMealPlan: 'CP',
            questions: [],
          }),
        };
      }
      if (url.includes('/api/public/reviews/survey-questions/evaluate')) {
        return {
          ok: true,
          status: 200,
          json: async () => [
            { id: 'cond-1', label: 'How was the included breakfast?', questionType: 'text' },
          ],
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/review/99?t=tok123']}>
        <Routes>
          <Route path="/review/:bookingId" element={<ReviewSubmitPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('How was the included breakfast?')).toBeInTheDocument();
    });

    const overallStars = screen.getByTestId('overall-rating-stars');
    const buttons = overallStars.querySelectorAll('button');
    fireEvent.click(buttons[2]); // 3 stars

    await waitFor(() => {
      const evalCalls = fetchMock.mock.calls.filter(([u]) =>
        String(u).includes('/api/public/reviews/survey-questions/evaluate'),
      );
      expect(evalCalls.length).toBeGreaterThanOrEqual(2);
      const lastBody = JSON.parse(String((evalCalls[evalCalls.length - 1][1] as RequestInit).body));
      expect(lastBody.selectedStars).toBe(3);
      expect(lastBody.bookingMealPlan).toBe('CP');
    });
  });
});
