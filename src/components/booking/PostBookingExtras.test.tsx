import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PostBookingExtras } from './PostBookingExtras';

describe('PostBookingExtras', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tells the guest to message the host and neither reads nor writes extras', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<PostBookingExtras bookingId={42} />);
    expect(screen.getByText('To add extras, please message your host.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
