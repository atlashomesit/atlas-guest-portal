import { useTranslation } from "@/i18n";

export type BunkPositionPreference = "any" | "lower" | "upper";

export interface BunkPreferenceSelectorProps {
  value: BunkPositionPreference;
  lowerBunkFeeInr?: number;
  onChange: (next: BunkPositionPreference) => void;
}

export default function BunkPreferenceSelector({
  value,
  lowerBunkFeeInr = 0,
  onChange,
}: BunkPreferenceSelectorProps) {
  const { t, formatCurrency } = useTranslation();

  const options: { id: BunkPositionPreference; label: string; note: string }[] = [
    { id: "any", label: t("bunkPreference.noPreference"), note: t("bunkPreference.freeAtCheckIn") },
    {
      id: "lower",
      label: t("bunkPreference.lowerBunk"),
      note:
        lowerBunkFeeInr > 0
          ? t("bunkPreference.perStayFee", { amount: formatCurrency(lowerBunkFeeInr) })
          : t("bunkPreference.freeSubjectToAvailability"),
    },
    {
      id: "upper",
      label: t("bunkPreference.upperBunk"),
      note: t("bunkPreference.freeSubjectToAvailability"),
    },
  ];

  return (
    <fieldset
      data-testid="hsl044-bunk-preference"
      style={{ border: "none", padding: 0, margin: "12px 0", display: "grid", gap: 8 }}
    >
      <legend style={{ fontSize: 14, fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>
        {t("bunkPreference.legend")}
      </legend>
      <div role="radiogroup" aria-label={t("bunkPreference.legend")} style={{ display: "grid", gap: 8 }}>
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              style={{
                textAlign: "left",
                minHeight: 44,
                padding: "10px 14px",
                borderRadius: 10,
                border: active ? "2px solid #0f172a" : "1px solid #cbd5e1",
                background: active ? "#f8fafc" : "#fff",
                cursor: "pointer",
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 14, color: "#0f172a" }}>{opt.label}</div>
              <div style={{ fontSize: 12, color: "#64748b" }}>{opt.note}</div>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
