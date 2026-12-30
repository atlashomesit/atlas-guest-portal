import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useBottomObstruction } from './useBottomObstruction';

describe('useBottomObstruction', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  const addBanner = () => {
    const el = document.createElement('div');
    el.style.position = 'fixed';
    el.getBoundingClientRect = () => ({ top: window.innerHeight - 120, bottom: window.innerHeight, height: 120 }) as DOMRect;
    document.body.appendChild(el);
  };

  it('reports the height a fixed bottom element covers', () => {
    addBanner();
    expect(renderHook(() => useBottomObstruction(true)).result.current).toBe(120);
  });

  it('is zero when disabled', () => {
    addBanner();
    expect(renderHook(() => useBottomObstruction(false)).result.current).toBe(0);
  });
});
