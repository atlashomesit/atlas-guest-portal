/**
 * GUEST-217: Coalesces ResizeObserver notifications onto requestAnimationFrame so callbacks
 * never synchronously mutate ancestor styles (e.g. `:root` CSS variables) or React layout
 * state inside the browser's ResizeObserver delivery pass — preventing continuous
 * `ResizeObserver loop completed with undelivered notifications.` errors.
 */
export function observeElementResize(
  target: Element | null | undefined,
  callback: () => void,
): () => void {
  if (!target || typeof ResizeObserver === 'undefined') {
    return () => {};
  }

  let rafId = 0;
  let disconnected = false;

  const schedule = () => {
    if (disconnected) return;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        if (!disconnected) {
          callback();
        }
      });
      return;
    }
    callback();
  };

  const observer = new ResizeObserver(schedule);
  observer.observe(target);

  return () => {
    disconnected = true;
    observer.disconnect();
    if (rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };
}
