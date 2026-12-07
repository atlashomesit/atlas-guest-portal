import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import GiftCertificatesPage from './GiftCertificatesPage';

describe('GiftCertificatesPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the honest message and no purchase form, and sends nothing', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<GiftCertificatesPage />);
    expect(screen.getByText("Gift certificates can't be bought online yet. Please ask the host.")).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByLabelText(/recipient email/i)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
