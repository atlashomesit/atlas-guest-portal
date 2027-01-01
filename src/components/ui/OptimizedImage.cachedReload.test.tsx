/**
 * TASK-10300104 (P0): Regression tests for unmocked <OptimizedImage /> on cached page reloads.
 *
 * When the browser resolves an already-cached `/img?...` response on initial mount or reload,
 * `img.complete === true && img.naturalWidth > 0` before any post-mount `onLoad` event fires.
 * The previous mount `useEffect(() => setIsLoaded(false), [src, fallbackKey])` wiped `isLoaded`
 * back to `false` forever, leaving storefront cards permanently stuck at `opacity-0`.
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import OptimizedImage from './OptimizedImage';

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

describe('TASK-10300104: OptimizedImage cached reload visibility', () => {
  let restoreImgProps: (() => void) | null = null;

  afterEach(() => {
    cleanup();
    restoreImgProps?.();
    restoreImgProps = null;
  });

  it('paints cached image with opacity-100 when showSkeleton={false} without needing post-mount onLoad', () => {
    restoreImgProps = mockImageCachedState(() => ({ complete: true, naturalWidth: 800 }));

    const { container } = render(
      <OptimizedImage
        src="https://cdn.example.com/media/home-card-1.jpg"
        alt="Hilltop Villa"
        showSkeleton={false}
      />,
    );

    const img = container.querySelector('img') as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.className).toContain('opacity-100');
    expect(img.className).not.toContain('opacity-0');
  });

  it('paints cached image with opacity-100 when showSkeleton={true} without needing post-mount onLoad', () => {
    restoreImgProps = mockImageCachedState(() => ({ complete: true, naturalWidth: 800 }));

    const { container } = render(
      <OptimizedImage
        src="https://cdn.example.com/media/home-card-2.jpg"
        alt="Garden Suite"
        showSkeleton={true}
      />,
    );

    const img = container.querySelector('img') as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.className).toContain('opacity-100');
    expect(img.className).not.toContain('opacity-0');
  });

  it('resets cleanly when switching src to an uncached URL, and stays opacity-100 when switching to another cached URL', () => {
    const cachedUrls = new Set(['cached-a.jpg', 'cached-b.jpg']);
    restoreImgProps = mockImageCachedState((img) => {
      const src = img.getAttribute('src') ?? '';
      const isCached = [...cachedUrls].some((token) => src.includes(token));
      return isCached ? { complete: true, naturalWidth: 800 } : { complete: false, naturalWidth: 0 };
    });

    const { container, rerender } = render(
      <OptimizedImage
        src="https://cdn.example.com/media/cached-a.jpg"
        alt="Cached A"
        showSkeleton={true}
      />,
    );

    let img = container.querySelector('img') as HTMLImageElement;
    expect(img.className).toContain('opacity-100');
    expect(img.className).not.toContain('opacity-0');

    // Switch to an uncached image: must reset cleanly to opacity-0 until onLoad fires
    rerender(
      <OptimizedImage
        src="https://cdn.example.com/media/uncached-c.jpg"
        alt="Uncached C"
        showSkeleton={true}
      />,
    );
    img = container.querySelector('img') as HTMLImageElement;
    expect(img.className).toContain('opacity-0');
    expect(img.className).not.toContain('opacity-100');

    fireEvent.load(img);
    expect(img.className).toContain('opacity-100');
    expect(img.className).not.toContain('opacity-0');

    // Switch to another cached image: must remain opacity-100 immediately without post-mount onLoad
    rerender(
      <OptimizedImage
        src="https://cdn.example.com/media/cached-b.jpg"
        alt="Cached B"
        showSkeleton={true}
      />,
    );
    img = container.querySelector('img') as HTMLImageElement;
    expect(img.className).toContain('opacity-100');
    expect(img.className).not.toContain('opacity-0');
  });

  it('keeps showSkeleton={false} visible on frame 0 even before an uncached image finishes loading', () => {
    restoreImgProps = mockImageCachedState(() => ({ complete: false, naturalWidth: 0 }));

    const { container } = render(
      <OptimizedImage
        src="https://cdn.example.com/media/uncached-frame0.jpg"
        alt="Frame 0"
        showSkeleton={false}
      />,
    );

    const img = container.querySelector('img') as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.className).toContain('opacity-100');
    expect(img.className).not.toContain('opacity-0');
  });
});
