import React, { useEffect, useRef, useState } from 'react';
import { Users, ChevronDown, Minus, Plus, Info } from 'lucide-react';
import { useTranslation } from '@/hooks/useTranslation';
import {
  formatAdultsChildrenLimitLabel,
  parseOptionalNonNegativeInt,
  parseOptionalPositiveInt,
} from '@/utils/guestLimits';

export interface GuestCounts {
  adults: number;
  children: number;
  infants: number;
  pets: number;
}

interface GuestTypeSelectorProps {
  value: GuestCounts;
  onChange: (counts: GuestCounts) => void;
  maxCapacity?: number;
  /** NEW-GCP-114: Optional per-room adult ceiling (null/undefined = bounded only by maxCapacity). */
  maxAdults?: number | null;
  /** NEW-GCP-114: Optional per-room child ceiling (0 = adults-only). */
  maxChildren?: number | null;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}

interface GuestTypeRowProps {
  label: string;
  sublabel?: string;
  value: number;
  min: number;
  max?: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  info?: string;
}

const InfoTip: React.FC<{ text: string }> = ({ text }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={rootRef} className="group/info relative">
      <button
        type="button"
        aria-label={t('sweep.moreInfo')}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={(e) => {
          if (!rootRef.current?.contains(e.relatedTarget as Node)) {
            setOpen(false);
          }
        }}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cta-primary)]"
      >
        <Info className="h-4 w-4" aria-hidden />
      </button>
      <div
        role="tooltip"
        className={`absolute left-0 bottom-full mb-2 w-48 p-2.5 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg shadow-[var(--shadow-level-2)] text-[13px] leading-relaxed text-[var(--text-muted)] z-50 ${
          open ? 'block' : 'hidden group-hover/info:block'
        }`}
      >
        {text}
      </div>
    </div>
  );
};

const GuestTypeRow: React.FC<GuestTypeRowProps> = ({
  label,
  sublabel,
  value,
  min,
  max,
  onChange,
  disabled = false,
  info,
}) => {
  const { t } = useTranslation();
  const isAtMin = value <= min;
  const isAtMax = max !== undefined && value >= max;

  return (
    <div className="flex items-center justify-between py-3 border-b border-[var(--border-subtle)] last:border-0">
      <div className="flex-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-[var(--text-primary)]">{label}</span>
          {info && <InfoTip text={info} />}
        </div>
        {sublabel && <span className="text-[13px] text-[var(--text-muted)]">{sublabel}</span>}
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onChange(value - 1)}
          disabled={isAtMin || disabled}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-primary)] transition-all hover:border-[var(--cta-primary)] hover:bg-[var(--bg-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cta-primary)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--border-subtle)] disabled:hover:bg-transparent"
          aria-label={t('sweep.decrease2', { toLowerCase: label.toLowerCase() })}
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="min-w-[2ch] text-center text-sm font-medium text-[var(--text-primary)]">{value}</span>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          disabled={isAtMax || disabled}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-primary)] transition-all hover:border-[var(--cta-primary)] hover:bg-[var(--bg-muted)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cta-primary)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--border-subtle)] disabled:hover:bg-transparent"
          aria-label={t('sweep.increase2', { toLowerCase: label.toLowerCase() })}
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export const GuestTypeSelector: React.FC<GuestTypeSelectorProps> = ({
  value,
  onChange,
  maxCapacity = 100,
  maxAdults = null,
  maxChildren = null,
  isOpen,
  onToggle,
  onClose,
}) => {
  const { t } = useTranslation();
  const dropdownRef = useRef<HTMLDivElement>(null);

  const normalizedMaxAdults = parseOptionalPositiveInt(maxAdults);
  const normalizedMaxChildren = parseOptionalNonNegativeInt(maxChildren);
  const effectiveMaxAdults = normalizedMaxAdults !== null ? Math.min(maxCapacity, normalizedMaxAdults) : maxCapacity;
  const effectiveMaxChildren =
    normalizedMaxChildren !== null
      ? Math.min(Math.max(0, maxCapacity - 1), normalizedMaxChildren)
      : Math.max(0, maxCapacity - 1);
  const adultsChildrenLimitLabel = formatAdultsChildrenLimitLabel(
    normalizedMaxAdults !== null ? effectiveMaxAdults : null,
    normalizedMaxChildren !== null ? effectiveMaxChildren : null,
    t,
  );

  // Calculate total occupancy (adults + children, excluding infants)
  const totalOccupancy = value.adults + value.children;
  
  // Summary display
  const guestCount = totalOccupancy;
  const parts: string[] = [];
  
  if (guestCount > 0) {
    parts.push(`${guestCount} guest${guestCount !== 1 ? 's' : ''}`);
  }
  if (value.infants > 0) {
    parts.push(`${value.infants} infant${value.infants !== 1 ? 's' : ''}`);
  }
  if (value.pets > 0) {
    parts.push(`${value.pets} pet${value.pets !== 1 ? 's' : ''}`);
  }
  
  const summary = parts.length > 0 ? parts.join(', ') : 'Add guests';

  // Close dropdown when clicking outside or pressing Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  const handleAdultsChange = (n: number) => {
    const newAdults = Math.max(1, Math.min(effectiveMaxAdults, n));
    const maxChildrenLeft = Math.min(effectiveMaxChildren, Math.max(0, maxCapacity - newAdults));
    const newChildren = Math.min(value.children, maxChildrenLeft);
    onChange({ ...value, adults: newAdults, children: newChildren });
  };

  const handleChildrenChange = (n: number) => {
    const maxChildrenLeft = Math.min(effectiveMaxChildren, Math.max(0, maxCapacity - value.adults));
    const newChildren = Math.max(0, Math.min(maxChildrenLeft, n));
    onChange({ ...value, children: newChildren });
  };

  const handleInfantsChange = (n: number) => {
    onChange({ ...value, infants: Math.max(0, n) });
  };

  const handlePetsChange = (n: number) => {
    onChange({ ...value, pets: Math.max(0, n) });
  };

  const isAtCapacity = totalOccupancy >= maxCapacity;

  return (
    <div className={`relative min-w-0 ${isOpen ? 'z-[70]' : 'z-[1]'}`} ref={dropdownRef}>
      <button
        type="button"
        onClick={onToggle}
        className="field-card flex h-full min-h-[112px] flex-col justify-start gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-level-1)] hover:shadow-[var(--shadow-level-2)] text-left w-full transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cta-primary)]"
        aria-expanded={isOpen}
        data-testid="hero-guest-toggle"
      >
        <span className="hf-field-label flex items-center gap-2 text-xs font-bold uppercase tracking-[0.10em] text-[var(--text-muted)]">
          <Users className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <span>{t('searchPage.guests')}</span>
        </span>
        <span className="guest-value flex items-center justify-between gap-2 font-medium text-[var(--text-primary)]">
          <span className="hf-value-text">{summary}</span>
          <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
        </span>
        {isAtCapacity && (
          <p className="text-[12px] leading-snug text-[var(--support-error)] font-medium">
            {t('sweep.maximum')} {maxCapacity} {t('bookingWidget.guest')}{maxCapacity === 1 ? '' : 's'}
          </p>
        )}
      </button>
      
      {isOpen && (
        <div
          role="dialog"
          aria-label={t('sweep.guestSelector')}
          data-testid="hero-guest-dropdown"
          className="absolute top-full left-0 mt-2 w-[min(22rem,calc(100vw-2rem))] bg-[var(--bg-surface)] rounded-xl shadow-[var(--shadow-level-3)] border border-[var(--border-subtle)] p-5 z-[80] pointer-events-auto"
        >
          <div className="flex flex-col">
            {adultsChildrenLimitLabel && (
              <p
                data-testid="guest-selector-adults-children-limit"
                className="mb-2 text-[12px] font-medium text-[var(--text-muted)]"
              >
                {adultsChildrenLimitLabel}
              </p>
            )}
            <GuestTypeRow
              label={t('sweep.adults')}
              sublabel="Ages 13+"
              value={value.adults}
              min={1}
              max={effectiveMaxAdults}
              onChange={handleAdultsChange}
              disabled={false}
            />
            
            <GuestTypeRow
              label={t('bookingWidget.children')}
              sublabel={effectiveMaxChildren === 0 ? t('guestCounts.adultsOnlyNoChildren') : 'Ages 2-12'}
              value={effectiveMaxChildren === 0 ? 0 : value.children}
              min={0}
              max={Math.min(effectiveMaxChildren, Math.max(0, maxCapacity - value.adults))}
              onChange={handleChildrenChange}
              disabled={isAtCapacity || effectiveMaxChildren === 0}
            />
            
            <GuestTypeRow
              label={t('sweep.infants')}
              sublabel="Under 2"
              value={value.infants}
              min={0}
              onChange={handleInfantsChange}
              info="Infants don't count toward occupancy limit"
            />
            
            <GuestTypeRow
              label={t('sweep.pets')}
              value={value.pets}
              min={0}
              onChange={handlePetsChange}
              info="Service animals always welcome"
            />
          </div>
          
          {isAtCapacity && (
            <div className="mt-3 pt-3 border-t border-[var(--border-subtle)]">
              <p className="text-[13px] text-[var(--support-error)] font-medium">
                {maxCapacity === 1 ? t('sweep.maxCapacityGuestOne', { count: maxCapacity }) : t('sweep.maxCapacityGuestMany', { count: maxCapacity })}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

