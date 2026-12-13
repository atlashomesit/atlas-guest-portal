import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AddToHomeScreenCard from './AddToHomeScreenCard';

describe('AddToHomeScreenCard (GUEST-148)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hides in standalone PWA mode', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addListener: vi.fn(), removeListener: vi.fn() }));
    render(<AddToHomeScreenCard />);
    expect(screen.queryByTestId('add-to-home-screen-card')).toBeNull();
  });

  it('shows instructions and persists dismiss', () => {
    render(<AddToHomeScreenCard />);
    expect(screen.getByTestId('add-to-home-screen-card')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('add-to-home-dismiss'));
    expect(screen.queryByTestId('add-to-home-screen-card')).toBeNull();
    expect(window.localStorage.getItem('atlas:add-to-home-dismissed')).toBe('1');
  });
});