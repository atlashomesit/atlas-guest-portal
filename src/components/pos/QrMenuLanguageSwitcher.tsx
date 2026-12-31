import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';
export interface QrMenuLocaleOption {
  code: string;
  label: string;
}

export const QR_MENU_LOCALES: QrMenuLocaleOption[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "te", label: "తెలుగు" },
  { code: "ta", label: "தமிழ்" },
  { code: "kn", label: "ಕನ್ನಡ" },
];

export interface LocalizedMenuFields {
  name: string;
  description?: string | null;
  translations?: Record<string, { name: string; description?: string | null }> | null;
}

export function resolveLocalizedDish(
  item: LocalizedMenuFields,
  locale: string
): { name: string; description?: string | null } {
  if (!locale || locale === "en" || !item.translations) {
    return { name: item.name, description: item.description };
  }
  const match = item.translations[locale];
  if (!match?.name) {
    return { name: item.name, description: item.description };
  }
  return { name: match.name, description: match.description ?? item.description };
}

export function QrMenuLanguageSwitcher({
  value,
  onChange,
  locales = QR_MENU_LOCALES,
}: {
  value: string;
  onChange: (code: string) => void;
  locales?: QrMenuLocaleOption[];
}) {
  const { t } = useTranslation();
  const rowRef = useRef<HTMLDivElement>(null);
  // Phones: fade whichever edge has chips hidden past it.
  const [edges, setEdges] = useState({ left: false, right: false });
  const updateEdges = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    const phone = window.matchMedia?.("(max-width: 639px)").matches ?? false;
    const left = phone && row.scrollLeft > 1;
    const right = phone && row.scrollWidth - row.clientWidth - row.scrollLeft > 1;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);
  useEffect(() => {
    updateEdges();
    window.addEventListener("resize", updateEdges);
    void document.fonts?.ready.then(updateEdges);
    return () => window.removeEventListener("resize", updateEdges);
  }, [updateEdges, locales]);
  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? "transparent, black 32px" : "black"}, ${edges.right ? "black calc(100% - 32px), transparent" : "black"})`
      : undefined;
  return (
    <div
      ref={rowRef}
      onScroll={updateEdges}
      role="group"
      aria-label={t('sweep.menuLanguage')}
      data-testid="qr-menu-language-switcher"
      style={{
        display: "flex",
        gap: 6,
        overflowX: "auto",
        paddingBottom: 4,
        WebkitOverflowScrolling: "touch",
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    >
      {locales.map((loc) => {
        const active = loc.code === value;
        return (
          <button
            key={loc.code}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(loc.code)}
            style={{
              whiteSpace: "nowrap",
              minHeight: 44,
              padding: "8px 14px",
              borderRadius: 999,
              border: active ? "1px solid #111827" : "1px solid #d1d5db",
              background: active ? "#111827" : "#ffffff",
              color: active ? "#ffffff" : "#111827",
              fontSize: 13,
              fontWeight: active ? 600 : 500,
              cursor: "pointer",
            }}
          >
            {loc.label}
          </button>
        );
      })}
    </div>
  );
}
