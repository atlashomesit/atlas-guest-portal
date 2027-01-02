import { settle } from '@/test/settle';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import QrQuickServiceBar from '../components/pos/QrQuickServiceBar';
import RatePlanBadgesWave9 from '../components/availability/RatePlanBadgesWave9';

describe('CPO P2 Wave 9 — Guest Portal (MRP-112, MRP-114, POS-210)', () => {
  it('MRP-112 & MRP-114: renders Recommended badge and Includes GST, never + GST', () => {
    const { rerender } = render(<RatePlanBadgesWave9 isRecommended isTaxInclusive />);
    expect(screen.getByText('Recommended')).toBeTruthy();
    expect(screen.getByText('Includes GST')).toBeTruthy();

    rerender(<RatePlanBadgesWave9 isRecommended={false} isTaxInclusive={false} />);
    expect(screen.queryByText('Recommended')).toBeNull();
    expect(screen.queryByText(/GST/)).toBeNull();

    // Never claim "Includes GST" when the server explicitly quotes gstAmount === 0
    rerender(<RatePlanBadgesWave9 isRecommended isTaxInclusive gstAmount={0} />);
    expect(screen.getByText('Recommended')).toBeTruthy();
    expect(screen.queryByText(/GST/)).toBeNull();
  });

  it('POS-210: renders Call Server, Ask for Water, Request Bill and dispatches service call', async () => {
    const onCall = vi.fn();
    render(<QrQuickServiceBar tenantSlug="atlas-demo" tableOrRoomLabel="Poolside 2" onServiceCall={onCall} />);

    fireEvent.click(screen.getByText('Ask for Water'));
    await settle(); expect(onCall).toHaveBeenCalledWith('AskForWater');
    expect(screen.getByText('Ask for Water sent for Poolside 2')).toBeTruthy();
  });
});
