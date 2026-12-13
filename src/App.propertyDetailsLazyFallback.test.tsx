import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PropertyDetailsLazyFallback } from './App';

describe('TASK-1040477: PropertyDetailsLazyFallback renders a clean loading skeleton without flashing Home Not Found', () => {
  it('renders neutral loading skeleton and status without any Home Not Found heading or text', () => {
    const { container } = render(<PropertyDetailsLazyFallback />);

    expect(screen.queryByText(/home not found/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /home not found/i })).not.toBeInTheDocument();

    const status = screen.getByRole('status');
    expect(status).toBeInTheDocument();
    expect(status).toHaveAttribute('data-testid', 'property-details-lazy-fallback');
    expect(screen.getByText(/loading property details/i)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/not found/i);
  });
});
