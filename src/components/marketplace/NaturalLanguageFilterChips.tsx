import { useSearchParams } from "react-router-dom";

const CHIP_KEYS = ["city", "guests", "category", "amenities", "checkIn"] as const;

export default function NaturalLanguageFilterChips() {
  const [params, setParams] = useSearchParams();
  // Only after a described-trip search; ordinary filters have their own controls.
  if (!params.get("nl")) return null;
  const chips = CHIP_KEYS.map((key) => {
    const value = params.get(key);
    if (!value) return null;
    const label =
      key === "amenities"
        ? value.replace(/,/g, ", ")
        : key === "guests"
          ? `${value} guests`
          : key === "checkIn"
            ? `${value} to ${params.get("checkOut") ?? ""}`
            : value;
    return { key, label };
  }).filter(Boolean) as Array<{ key: string; label: string }>;

  if (chips.length === 0) return null;

  function clearKey(key: string) {
    const next = new URLSearchParams(params);
    next.delete(key);
    if (key === "checkIn") next.delete("checkOut");
    setParams(next, { replace: true });
  }

  return (
    <div className="flex flex-wrap gap-2 px-4 py-2" data-testid="nl-filter-chips">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className="inline-flex items-center gap-2 rounded-full border border-border-subtle bg-bg-surface px-3 py-1 text-xs font-medium min-h-[36px]"
          onClick={() => clearKey(chip.key)}
        >
          {chip.label}
          <span aria-hidden>×</span>
        </button>
      ))}
    </div>
  );
}