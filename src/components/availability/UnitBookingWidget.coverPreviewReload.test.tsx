/**
 * TASK-10300104 (P0): Regression test proving BookingCoverPreview never stays hidden (`display: none`)
 * on browser reload when the cover image is already cached (`complete: true, naturalWidth: 800`).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BookingCoverPreview } from './UnitBookingWidget';

function mockImageCachedState(
  resolver: (img: HTMLImageElement) => { complete: boolean; naturalWidth: number },
) {
  const originalComplete = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'complete');
  const originalNaturalWidth = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'naturalWidth');

  Object.defineProperty(HTMLImageElement.prototype, 'complete', {
    configurable: true,
    get() {
      return resolver(this as HTMLImageElement).complete;
    },
  });
  Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', {
    configurable: true,
    get() {
      return resolver(this as HTMLImageElement).naturalWidth;
    },
  });

  return () => {
    if (originalComplete) {
      Object.defineProperty(HTMLImageElement.prototype, 'complete', originalComplete);
    } else {
      delete (HTMLImageElement.prototype as unknown as Record<string, unknown>).complete;
    }
    if (originalNaturalWidth) {
      Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', originalNaturalWidth);
    } else {
      delete (HTMLImageElement.prototype as unknown as Record<string, unknown>).naturalWidth;
    }
  };
}

describe('TASK-10300104: BookingCoverPreview cached reload visibility', () => {
  let restoreImgProps: (() => void) | null = null;

  afterEach(() => {
    cleanup();
    restoreImgProps?.();
    restoreImgProps = null;
  });

  it('does NOT remain display:none when the cover image is already cached (complete: true, naturalWidth: 800)', () => {
    restoreImgProps = mockImageCachedState(() => ({ complete: true, naturalWidth: 800 }));

    render(
      <BookingCoverPreview
        src="https://atlashomestorage.blob.core.windows.net/media/cached-cover.jpg"
        alt="Cached Cover"
      />,
    );

    const box = screen.getByTestId('bw-cover-preview');
    expect(box.style.display).not.toBe('none');
    expect(box.style.display).toBe('');
  });

  it('resets cleanly when switching to an uncached cover and stays visible when switching to another cached cover', () => {
    const cachedTokens = new Set(['cover-a.jpg', 'cover-b.jpg']);
    restoreImgProps = mockImageCachedState((img) => {
      const src = img.getAttribute('src') ?? '';
      const isCached = [...cachedTokens].some((t) => src.includes(t));
      return isCached ? { complete: true, naturalWidth: 800 } : { complete: false, naturalWidth: 0 };
    });

    const { rerender } = render(
      <BookingCoverPreview
        src="https://atlashomestorage.blob.core.windows.net/media/cover-a.jpg"
        alt="Cover A"
      />,
    );
    expect(screen.getByTestId('bw-cover-preview').style.display).toBe('');

    // Switch to uncached cover -> hidden until onLoad fires
    rerender(
      <BookingCoverPreview
        src="https://atlashomestorage.blob.core.windows.net/media/uncached-c.jpg"
        alt="Cover C"
      />,
    );
    const hiddenBox = screen.getByTestId('bw-cover-preview');
    expect(hiddenBox.style.display).toBe('none');

    fireEvent.load(hiddenBox.querySelector('img') as HTMLImageElement);
    expect(screen.getByTestId('bw-cover-preview').style.display).toBe('');

    // Switch to another cached cover -> stays visible immediately
    rerender(
      <BookingCoverPreview
        src="https://atlashomestorage.blob.core.windows.net/media/cover-b.jpg"
        alt="Cover B"
      />,
    );
    expect(screen.getByTestId('bw-cover-preview').style.display).toBe('');
  });
});
