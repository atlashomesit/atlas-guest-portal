import { useEffect } from 'react';
import { STICKY_BAR_OFFSET_VAR } from '@/components/property/propertyHelpEvents';
import { observeElementResize } from '@/utils/safeResizeObserver';

/**
 * G2 journey 25: a bar fixed to the bottom edge of a phone screen (the checkout page's Pay bar) publishes its live height in
 * `--pp-sticky-bar-offset` on <body>, so the privacy banner sits on top of it instead of over it (CookieConsentBanner reads the
 * variable; the listing page's Reserve bar publishes it the same way). A bar that is `display: none` at this width measures 0px.
 * The variable is removed when the page is left. Takes the element (hold it in state through a callback ref): the bar is not in the DOM
 * until the page has finished loading its hold.
 */
export function useStickyBarOffset(bar: HTMLElement | null): void {
  useEffect(() => {
    if (!bar || typeof document === 'undefined') return undefined;
    const body = document.body;
    const apply = () => {
      // A bar laid out in the page (tablet checkout) covers nothing, so it needs no room kept for it.
      const inFlow = window.getComputedStyle(bar).position === 'static';
      const nextValue = `${inFlow ? 0 : Math.round(bar.getBoundingClientRect().height)}px`;
      if (body.style.getPropertyValue(STICKY_BAR_OFFSET_VAR) !== nextValue) {
        body.style.setProperty(STICKY_BAR_OFFSET_VAR, nextValue);
      }
    };
    apply();
    const stopObserving = observeElementResize(bar, apply);
    window.addEventListener('resize', apply);
    return () => {
      stopObserving();
      window.removeEventListener('resize', apply);
      body.style.removeProperty(STICKY_BAR_OFFSET_VAR);
    };
  }, [bar]);
}
