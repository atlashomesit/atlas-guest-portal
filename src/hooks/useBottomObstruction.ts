import { useEffect, useState } from 'react';

/** Pixels covered at the foot of the viewport by fixed elements (cookie banner, chat button). */
export function useBottomObstruction(enabled: boolean): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const measure = () => {
      let top = window.innerHeight;
      document.querySelectorAll<HTMLElement>('body *').forEach((el) => {
        if (window.getComputedStyle(el).position !== 'fixed') return;
        const r = el.getBoundingClientRect();
        // Only things anchored in the lower half: not headers or full-screen overlays.
        if (r.height > 0 && r.top > window.innerHeight / 2 && r.bottom <= window.innerHeight + 1) top = Math.min(top, r.top);
      });
      setHeight(Math.ceil(window.innerHeight - top));
    };
    measure();
    const observer = new MutationObserver(measure);
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [enabled]);
  return enabled ? height : 0;
}
