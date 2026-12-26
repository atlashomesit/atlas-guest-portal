import React, { useState } from "react";
import { api } from "../../api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';

export interface StayPreferenceOption {
  slug: string;
  label: string;
  emoji: string;
}

export const STAY_PREFERENCE_OPTIONS: readonly StayPreferenceOption[] = [
  { slug: "infant_crib", get label() { return translate('sweep.infantCrib'); }, emoji: "🍼" },
  { slug: "ground_floor", get label() { return translate('sweep.groundFloorAccess'); }, emoji: "♿" },
  { slug: "quiet_room", get label() { return translate('sweep.quietRoom'); }, emoji: "🤫" },
  { slug: "extra_pillows", get label() { return translate('sweep.extraPillows'); }, emoji: "🛏️" },
  { slug: "early_arrival", get label() { return translate('sweep.earlyArrivalRequest'); }, emoji: "⏰" },
  { slug: "celebration_setup", get label() { return translate('sweep.anniversaryBirthdaySetup'); }, emoji: "🎉" },
] as const;

const LEGACY_SLUG_ALIASES: Record<string, string> = {
  ground_floor_access: "ground_floor",
};

function normalizeStayPreferenceTags(raw: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const tag of raw) {
    const trimmed = tag.trim().toLowerCase();
    if (!trimmed) continue;
    const mapped = LEGACY_SLUG_ALIASES[trimmed] ?? trimmed;
    if (!seen.has(mapped)) {
      seen.add(mapped);
      normalized.push(mapped);
    }
  }
  return normalized;
}

export interface StayPreferenceChipsProps {
  selected: string[];
  onChange: (next: string[]) => void;
  title?: string;
  subtitle?: string;
  disabled?: boolean;
  testIdPrefix?: string;
}

export const StayPreferenceChips: React.FC<StayPreferenceChipsProps> = ({
  selected,
  onChange,
  title = "Quick stay preferences",
  subtitle = "Tap any requests so your host and housekeeping team can prepare ahead.",
  disabled = false,
  testIdPrefix = "stay-pref",
}) => {
  const toggle = (slug: string) => {
    if (disabled) return;
    if (selected.includes(slug)) {
      onChange(selected.filter((s) => s !== slug));
    } else {
      onChange([...selected, slug]);
    }
  };

  return (
    <div
      data-testid={`${testIdPrefix}-container`}
      style={{
        borderRadius: 12,
        border: "1px solid var(--gd-border, #e2e8f0)",
        padding: "14px 16px",
        background: "var(--gd-surface, #ffffff)",
      }}
    >
      <div style={{ fontSize: 14, fontWeight: 600, color: "var(--gd-ink, #0f172a)" }}>
        {title}
      </div>
      <div style={{ fontSize: 12, color: "var(--gd-faint, #64748b)", marginTop: 2, marginBottom: 10 }}>
        {subtitle}
      </div>
      <div
        role="group"
        aria-label={title}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        {STAY_PREFERENCE_OPTIONS.map((opt) => {
          const isSelected = selected.includes(opt.slug);
          return (
            <button
              key={opt.slug}
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              disabled={disabled}
              data-testid={`${testIdPrefix}-chip-${opt.slug}`}
              onClick={() => toggle(opt.slug)}
              style={{
                minHeight: 44,
                padding: "8px 14px",
                borderRadius: 9999,
                border: isSelected
                  ? "1.5px solid var(--gd-accent, #0f766e)"
                  : "1px solid var(--gd-border, #cbd5e1)",
                background: isSelected
                  ? "var(--gd-accent-soft, #f0fdfa)"
                  : "var(--gd-bg, #f8fafc)",
                color: isSelected
                  ? "var(--gd-accent-text, #0f766e)"
                  : "var(--gd-ink, #1e293b)",
                fontSize: 13,
                fontWeight: isSelected ? 600 : 500,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                cursor: disabled ? "not-allowed" : "pointer",
                transition: "all 150ms ease",
                maxWidth: "100%",
                textAlign: "left",
              }}
            >
              <span aria-hidden="true">{opt.emoji}</span>
              <span>{opt.label}</span>
              {isSelected && <span aria-hidden="true">✓</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface SelfCheckInStayPreferencesProps {
  bookingId: number;
  token: string;
  initialTags?: string[];
  initialNote?: string;
}

export const SelfCheckInStayPreferences: React.FC<SelfCheckInStayPreferencesProps> = ({
  bookingId,
  token,
  initialTags = [],
}) => {
  const { t } = useTranslation();
  const [tags, setTags] = useState<string[]>(() => normalizeStayPreferenceTags(initialTags));
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setStatus("idle");
    setErrorMsg(null);
    try {
      const payloadTags = normalizeStayPreferenceTags(tags);
      const res = await api.patch<{ bookingId?: number; stayPreferenceTags?: string[] }>(
        `/guest/bookings/${bookingId}/stay-preferences`,
        {
          tags: payloadTags,
        },
        { params: token ? { t: token } : undefined },
      );
      if (Array.isArray(res?.data?.stayPreferenceTags)) {
        setTags(normalizeStayPreferenceTags(res.data.stayPreferenceTags));
      }
      setStatus("saved");
    } catch (err: unknown) {
      const apiErr = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setStatus("error");
      setErrorMsg(
        typeof apiErr === "string" && apiErr.trim().length > 0
          ? apiErr.trim()
          : "Could not save preferences right now. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="self-checkin-stay-preferences" className="text-left">
      <StayPreferenceChips
        selected={tags}
        onChange={(next) => {
          setTags(next);
          if (status === "saved") setStatus("idle");
        }}
        title={t('selfCheckIn.stayPreferences')}
        subtitle="Update your room setup requests before arrival."
        testIdPrefix="checkin-stay-pref"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          data-testid="checkin-stay-pref-save"
          className="min-h-[44px] rounded-xl bg-brand-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60 transition"
        >
          {saving ? "Saving…" : "Save preferences"}
        </button>
        {status === "saved" && (
          <span role="status" data-testid="checkin-stay-pref-saved" className="text-xs font-semibold text-green-700">
            {t('sweep.preferencesSaved')}
          </span>
        )}
        {status === "error" && errorMsg && (
          <span role="alert" data-testid="checkin-stay-pref-error" className="text-xs text-red-600">
            {errorMsg}
          </span>
        )}
      </div>
    </div>
  );
};

export default StayPreferenceChips;
