import { Ref } from "react";
import { FiMessageCircle } from "react-icons/fi";

import { SUPPORT_DRAWER_COPY } from "../../config/supportDrawerCopy";

interface SupportWidgetTriggerProps {
  bottomSpacing: string;
  onOpen: () => void;
  triggerRef?: Ref<HTMLButtonElement>;
  onFocus?: () => void;
  onBlur?: () => void;
  placement?: "floating" | "inline" | "search";
  collisionHidden?: boolean;
}

const SupportWidgetTrigger = ({
  bottomSpacing,
  onOpen,
  triggerRef,
  onFocus,
  onBlur,
  placement = "floating",
  collisionHidden = false,
}: SupportWidgetTriggerProps) => (
  <button
    type="button"
    ref={triggerRef}
    onClick={onOpen}
    onFocus={onFocus}
    onBlur={onBlur}
    data-testid="support-widget-trigger"
    data-placement={placement}
    data-collision-hidden={collisionHidden ? "true" : undefined}
    aria-hidden={collisionHidden || undefined}
    tabIndex={collisionHidden ? -1 : undefined}
    className={`${placement === "floating" ? "fixed right-4 z-[var(--z-floating)] md:right-5" : "static"} ${placement === "search" ? "search-support-trigger" : ""} inline-flex items-center gap-3 rounded-full border border-border-subtle bg-[color-mix(in_srgb,var(--bg-surface)_96%,#f3f0ea_10%)] px-4 py-3 text-sm font-semibold text-text-primary shadow-level3 ring-1 ring-border-subtle transition hover:-translate-y-0.5 hover:shadow-level4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-primary`}
    style={
      placement === "floating"
        ? {
            bottom: bottomSpacing,
            ...(collisionHidden ? { visibility: "hidden", pointerEvents: "none", opacity: 0 } : undefined),
          }
        : undefined
    }
    aria-label={SUPPORT_DRAWER_COPY.trigger.ariaLabel}
  >
    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--cta-primary)_12%,transparent)] text-lg text-accent-primary">
      <FiMessageCircle aria-hidden="true" />
    </span>
    <span className="flex flex-col leading-tight text-left">
      <span className="text-sm font-semibold">{SUPPORT_DRAWER_COPY.trigger.label}</span>{" "}
      <span className="text-[11px] text-text-muted">{SUPPORT_DRAWER_COPY.trigger.helper}</span>
    </span>
  </button>
);

export default SupportWidgetTrigger;
