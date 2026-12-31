import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useIsPhone } from "@/hooks/useIsPhone";

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/**
 * Proposal P30: on phones an optional form is one row that opens on tap. The form stays mounted, so typed
 * text survives; a row holding typed text or an error does not close. Laptop: the children, unchanged.
 */
export function PhoneFold({ title, state, testId, children }: {
  title: string;
  state?: string;
  testId: string;
  children: ReactNode;
}) {
  const isPhone = useIsPhone();
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const typed = useRef(new Set<Field>());

  const holdsWork = () =>
    Boolean(bodyRef.current?.querySelector('[role="alert"]')) ||
    [...typed.current].some((el) => el.isConnected && el.value !== "");

  // A save can fail after the row was closed: an error opens its row.
  useEffect(() => {
    const body = bodyRef.current;
    if (!isPhone || !body) return undefined;
    const observer = new MutationObserver(() => {
      if (body.querySelector('[role="alert"]')) setOpen(true);
    });
    observer.observe(body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [isPhone]);

  return (
    <div data-testid={testId}>
      {isPhone && (
        <button
          type="button"
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-bg-surface px-4 py-2 text-left"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((v) => (v ? holdsWork() : true))}
        >
          <span className="text-sm font-semibold text-text-primary">{title}</span>
          <span className="flex shrink-0 items-center gap-2 text-xs text-text-muted">
            {state}
            <ChevronDown className={`h-4 w-4 ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          </span>
        </button>
      )}
      <div
        id={bodyId}
        ref={bodyRef}
        // The row already carries the title (and state), so the card's own heading line is left out on phones.
        className={isPhone ? `[&_[data-fold-heading]]:hidden ${open ? "mt-2" : "hidden"}` : undefined}
        onInput={(e: FormEvent) => typed.current.add(e.target as Field)}
        // A sent form holds nothing unsaved; a failed one shows an alert, which keeps the row open.
        onSubmit={() => typed.current.clear()}
      >
        {children}
      </div>
    </div>
  );
}
