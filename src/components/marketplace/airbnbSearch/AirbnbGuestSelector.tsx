import { useEffect, useRef } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { GuestCounts } from '@/components/ui/GuestTypeSelector';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useTranslation } from '@/hooks/useTranslation';

type RowProps = {
  label: string;
  sublabel?: string;
  value: number;
  min: number;
  max?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
};

function GuestRow({ label, sublabel, value, min, max, onChange, disabled }: RowProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between border-b border-border py-3 last:border-0">
      <div>
        <p className="text-sm font-medium text-text-primary">{label}</p>
        {sublabel && <p className="text-xs text-text-muted">{sublabel}</p>}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label={t('sweep.decrease2', { toLowerCase: label.toLowerCase() })}
          disabled={disabled || value <= min}
          onClick={() => onChange(value - 1)}
          className="inline-flex h-8 w-8 max-sm:h-11 max-sm:w-11 items-center justify-center rounded-full border border-border disabled:opacity-40"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="min-w-[1.5rem] text-center text-sm font-medium">{value}</span>
        <button
          type="button"
          aria-label={t('sweep.increase2', { toLowerCase: label.toLowerCase() })}
          disabled={disabled || (max !== undefined && value >= max)}
          onClick={() => onChange(value + 1)}
          className="inline-flex h-8 w-8 max-sm:h-11 max-sm:w-11 items-center justify-center rounded-full border border-border disabled:opacity-40"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

type Props = {
  value: GuestCounts;
  onChange: (counts: GuestCounts) => void;
  maxCapacity?: number;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  summary: string;
  preserveFlowPointerTargets?: boolean;
  /** Phones: open the list in the page flow, full card width, instead of floating over what follows. */
  inFlowOnPhones?: boolean;
};

export function AirbnbGuestSelector({
  value,
  onChange,
  maxCapacity = 100,
  isOpen,
  onToggle,
  onClose,
  summary,
  preserveFlowPointerTargets = false,
  inFlowOnPhones = false,
}: Props) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const totalOccupancy = value.adults + value.children;
  const isAtCapacity = totalOccupancy >= maxCapacity;

  // TASK-4439: focus trap + focus return (WCAG 2.4.3 / 2.1.2)
  const dialogRef = useFocusTrap<HTMLDivElement>(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    };
    // TASK-4439: Escape must close — with the focus trap active, click-outside
    // alone would leave keyboard users with no way to dismiss the popover.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const eventName = preserveFlowPointerTargets ? 'click' : 'mousedown';
    document.addEventListener(eventName, onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener(eventName, onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose, preserveFlowPointerTargets]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-label={t('sweep.selectGuests')}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center text-left text-sm text-text-body"
        data-testid="airbnb-search-guests-trigger"
      >
        {summary}
      </button>
      {isOpen && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label={t('sweep.guestSelector')}
          className={`absolute left-0 top-full z-50 mt-2 min-w-[300px] rounded-2xl border border-border bg-bg-surface p-4 shadow-lg ${inFlowOnPhones ? 'max-sm:static max-sm:w-[calc(100%+3.75rem)] max-sm:min-w-0 max-sm:p-3' : ''}`}
        >
          <GuestRow
            label={t('sweep.adults')}
            sublabel="Ages 13+"
            value={value.adults}
            min={1}
            max={maxCapacity}
            onChange={(n) => {
              const adults = Math.max(1, Math.min(maxCapacity, n));
              const children = Math.min(value.children, maxCapacity - adults);
              onChange({ ...value, adults, children });
            }}
          />
          <GuestRow
            label={t('bookingWidget.children')}
            sublabel="Ages 2–12"
            value={value.children}
            min={0}
            max={maxCapacity - value.adults}
            onChange={(n) => onChange({ ...value, children: Math.max(0, Math.min(maxCapacity - value.adults, n)) })}
            disabled={isAtCapacity}
          />
          <GuestRow
            label={t('sweep.infants')}
            sublabel="Under 2"
            value={value.infants}
            min={0}
            max={5}
            onChange={(n) => onChange({ ...value, infants: Math.max(0, Math.min(5, n)) })}
          />
          <GuestRow
            label={t('sweep.pets')}
            value={value.pets}
            min={0}
            max={5}
            onChange={(n) => onChange({ ...value, pets: Math.max(0, Math.min(5, n)) })}
          />
        </div>
      )}
    </div>
  );
}
