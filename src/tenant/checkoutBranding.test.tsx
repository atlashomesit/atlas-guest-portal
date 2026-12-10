/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { settle } from '@/test/settle';
import { contrastSafeAccent, useCheckoutBranding, useCheckoutLogo } from './checkoutBranding';

describe('PAY-087 checkout branding override', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('style');
  });

  it('keeps a dark colour, darkens a light one, rejects junk', () => {
    expect(contrastSafeAccent('#0e7490')).toBe('#0e7490');
    expect(contrastSafeAccent('#ffff00')).not.toBe('#ffff00');
    expect(contrastSafeAccent('red;}body{display:none')).toBeNull();
  });

  it('applies the colour and logo while checkout is open and puts the website ones back', async () => {
    document.documentElement.style.setProperty('--brand-primary', '#111111');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ brandColor: '#0e7490', logoUrl: 'https://cdn.example.com/c.png' }) })));
    const logo = renderHook(() => useCheckoutLogo());
    const page = renderHook(() => useCheckoutBranding());

    await settle();
    expect(page.result.current).toBe('#0e7490');
    expect(logo.result.current).toBe('https://cdn.example.com/c.png');
    expect(document.documentElement.style.getPropertyValue('--brand-primary')).toBe('#0e7490');

    page.unmount();
    expect(document.documentElement.style.getPropertyValue('--brand-primary')).toBe('#111111');
    await settle();
    expect(logo.result.current).toBeNull();
  });
});
