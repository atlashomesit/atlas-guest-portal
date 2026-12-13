import React, { useState } from "react";
import { buildApiUrl } from "../../api/client";

export interface GatePassVehicleInput {
  plateNumber: string;
  model: string;
}

export interface GatedCommunityGatePassSectionProps {
  bookingRef: string;
  lastName: string;
  token?: string | null;
  initialVehicles?: Array<{ plateNumber: string; model?: string | null }>;
  initialPassengerNames?: string[];
  initialConsentAccepted?: boolean;
}

/**
 * CLU-121: Collect guest vehicle plates, models, and passenger names during SelfCheckIn
 * for gated-community villas, with explicit DPDP society-security sharing consent.
 */
export const GatedCommunityGatePassSection: React.FC<GatedCommunityGatePassSectionProps> = ({
  bookingRef,
  lastName,
  token,
  initialVehicles,
  initialPassengerNames,
  initialConsentAccepted = false,
}) => {
  const [vehicles, setVehicles] = useState<GatePassVehicleInput[]>(() =>
    initialVehicles && initialVehicles.length > 0
      ? initialVehicles.map((v) => ({ plateNumber: v.plateNumber, model: v.model ?? "" }))
      : [{ plateNumber: "", model: "" }],
  );
  const [passengersText, setPassengersText] = useState<string>(() =>
    (initialPassengerNames ?? []).join(", "),
  );
  const [consentAccepted, setConsentAccepted] = useState<boolean>(initialConsentAccepted);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const updateVehicle = (idx: number, field: keyof GatePassVehicleInput, value: string) => {
    setVehicles((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const addVehicle = () => {
    setVehicles((prev) => (prev.length >= 10 ? prev : [...prev, { plateNumber: "", model: "" }]));
  };

  const removeVehicle = (idx: number) => {
    setVehicles((prev) => (prev.length <= 1 ? [{ plateNumber: "", model: "" }] : prev.filter((_, i) => i !== idx)));
  };

  const handleSave = async () => {
    const cleanedVehicles = vehicles
      .map((v) => ({ plateNumber: v.plateNumber.trim().toUpperCase(), model: v.model.trim() || null }))
      .filter((v) => v.plateNumber.length > 0);
    const cleanedPassengers = passengersText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if ((cleanedVehicles.length > 0 || cleanedPassengers.length > 0) && !consentAccepted) {
      setStatus({
        kind: "error",
        text: "Please tick the consent box to share vehicle plates and passenger names with society security.",
      });
      return;
    }

    setSaving(true);
    setStatus(null);
    try {
      const tokenQuery = token ? `?t=${encodeURIComponent(token)}` : "";
      const url = buildApiUrl(`/api/public/checkin/${encodeURIComponent(bookingRef)}/gate-pass${tokenQuery}`);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lastName,
          token: token ?? undefined,
          vehicles: cleanedVehicles,
          passengerNames: cleanedPassengers,
          consentAccepted,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody?.error || "Could not save gate-pass details.");
      }
      setStatus({ kind: "success", text: "Gate-pass vehicle & passenger list saved for society security." });
    } catch (e: unknown) {
      setStatus({ kind: "error", text: e instanceof Error ? e.message : "Could not save gate-pass details." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      data-testid="clu121-guest-gate-pass-section"
      className="rounded-xl border border-border-subtle bg-bg-surface p-4 text-left"
    >
      <h3 className="text-sm font-semibold text-text-primary">Society security gate pass (vehicles &amp; passengers)</h3>
      <p className="mt-1 text-xs text-text-secondary">
        This gated villa requires car registration numbers and passenger names for smooth entry at the society gate.
      </p>

      <div className="mt-3 space-y-2">
        {vehicles.map((v, idx) => (
          <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input
              type="text"
              placeholder="Vehicle plate (e.g. MH-01-AB-1234)"
              aria-label={`Vehicle ${idx + 1} plate number`}
              data-testid={`clu121-plate-input-${idx}`}
              value={v.plateNumber}
              onChange={(e) => updateVehicle(idx, "plateNumber", e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-bg-page px-3 py-2 text-sm text-text-primary"
            />
            <input
              type="text"
              placeholder="Car model (e.g. Toyota Innova)"
              aria-label={`Vehicle ${idx + 1} model`}
              data-testid={`clu121-model-input-${idx}`}
              value={v.model}
              onChange={(e) => updateVehicle(idx, "model", e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-bg-page px-3 py-2 text-sm text-text-primary"
            />
            {vehicles.length > 1 && (
              <button
                type="button"
                onClick={() => removeVehicle(idx)}
                data-testid={`clu121-remove-vehicle-${idx}`}
                className="rounded-lg border border-border-subtle px-3 py-2 text-xs text-text-secondary"
              >
                Remove
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={addVehicle}
          data-testid="clu121-add-vehicle-btn"
          className="text-xs font-medium text-brand-primary underline"
        >
          + Add another vehicle
        </button>
      </div>

      <div className="mt-3">
        <label htmlFor="clu121-passengers" className="block text-xs font-medium text-text-secondary">
          Passenger full names (comma-separated)
        </label>
        <input
          id="clu121-passengers"
          type="text"
          placeholder="e.g. Meera Kulkarni, Kabir Kulkarni"
          data-testid="clu121-passengers-input"
          value={passengersText}
          onChange={(e) => setPassengersText(e.target.value)}
          className="mt-1 w-full rounded-lg border border-border-subtle bg-bg-page px-3 py-2 text-sm text-text-primary"
        />
      </div>

      <label className="mt-3 flex items-start gap-2 text-xs text-text-secondary">
        <input
          type="checkbox"
          checked={consentAccepted}
          onChange={(e) => setConsentAccepted(e.target.checked)}
          data-testid="clu121-dpdp-consent-checkbox"
          className="mt-0.5"
        />
        <span>
          I consent to share these vehicle plate numbers and passenger names with the property&apos;s society security for gate entry (deleted on DPDP erasure).
        </span>
      </label>

      {status && (
        <p
          role={status.kind === "error" ? "alert" : "status"}
          data-testid="clu121-gate-pass-status"
          className={`mt-2 text-xs ${status.kind === "error" ? "text-red-600" : "text-emerald-700"}`}
        >
          {status.text}
        </p>
      )}

      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        data-testid="clu121-save-gate-pass-btn"
        className="mt-3 rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {saving ? "Saving..." : "Save gate-pass details"}
      </button>
    </section>
  );
};
