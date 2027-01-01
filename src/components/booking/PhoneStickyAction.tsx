import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { useIsPhone } from "@/hooks/useIsPhone";
import { STICKY_BAR_OFFSET_VAR } from "@/components/property/propertyHelpEvents";
import { observeElementResize } from "@/utils/safeResizeObserver";

/**
 * Proposal P32: on phones the step's main button (with the notice or tick box above it) stays stuck to the bottom of the screen. The bar publishes
 * its height the way the Reserve and Pay bars do, so the cookie banner and "Chat with us" sit above it.
 * Laptop: `contents`, so the button is laid out exactly as before.
 */
export function PhoneStickyAction({ children }: { children: ReactNode }) {
  const isPhone = useIsPhone();
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!isPhone || !bar) return undefined;
    const root = document.documentElement;
    const body = document.body;
    const apply = () => {
      const value = `${Math.round(bar.getBoundingClientRect().height)}px`;
      root.style.setProperty(STICKY_BAR_OFFSET_VAR, value);
      body.style.setProperty(STICKY_BAR_OFFSET_VAR, value);
    };
    apply();
    const stopObserving = observeElementResize(bar, apply);
    return () => {
      stopObserving();
      root.style.setProperty(STICKY_BAR_OFFSET_VAR, "0px");
      body.style.removeProperty(STICKY_BAR_OFFSET_VAR);
    };
  }, [isPhone]);

  // The tap can now come from anywhere on the page, so an error it raises may be off screen: bring it into view.
  const revealError = (event: MouseEvent) => {
    const card = barRef.current?.closest(".rounded-2xl");
    if (!isPhone || !card || !(event.target as Element).closest("button")) return;
    const alerts = () => [...card.querySelectorAll<HTMLElement>('[role="alert"]')];
    const before = new Set(alerts());
    window.setTimeout(() => {
      if (!card.isConnected) return;
      const now = alerts();
      const target = now.find((el) => !before.has(el)) ?? now[now.length - 1];
      if (!target) return;
      const box = target.getBoundingClientRect();
      const barTop = barRef.current?.getBoundingClientRect().top ?? window.innerHeight;
      if (box.top < 0 || box.bottom > barTop) target.scrollIntoView({ block: "center" });
    }, 0);
  };

  return (
    <div
      ref={barRef}
      onClickCapture={revealError}
      data-testid="phone-sticky-action"
      className={
        isPhone
          ? "fixed inset-x-0 bottom-0 z-40 border-t border-border-subtle bg-bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]"
          : "contents"
      }
    >
      {children}
    </div>
  );
}
