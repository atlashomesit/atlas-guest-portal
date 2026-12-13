export interface SafetyEmergencyData {
  visible?: boolean;
  caretakerPhone?: string | null;
  hospitalName?: string | null;
  hospitalPhone?: string | null;
  hospitalMapsUrl?: string | null;
  policePhone?: string | null;
  fireExitInstructions?: string | null;
  powerBackupInstructions?: string | null;
}

function telHref(digits: string) {
  const clean = digits.replace(/[^\d+]/g, "");
  return clean ? `tel:${clean}` : undefined;
}

export default function EmergencySafetyCard({ data }: { data: SafetyEmergencyData }) {
  if (!data?.visible) return null;
  const hasCall =
    data.caretakerPhone || data.hospitalPhone || data.policePhone;
  if (!hasCall && !data.fireExitInstructions && !data.powerBackupInstructions && !data.hospitalName) {
    return null;
  }

  return (
    <section
      className="rounded-2xl border border-red-200 bg-red-50/80 p-5"
      data-testid="emergency-safety-card"
      aria-labelledby="emergency-safety-title"
    >
      <h2 id="emergency-safety-title" className="text-sm font-semibold text-red-900 mb-3">
        Safety &amp; emergency
      </h2>
      <div className="flex flex-col gap-3">
        {data.caretakerPhone && (
          <a
            href={telHref(data.caretakerPhone)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-red-700 px-4 text-sm font-medium text-white"
            data-testid="emergency-call-caretaker"
          >
            Call caretaker
          </a>
        )}
        {data.hospitalPhone && (
          <a
            href={telHref(data.hospitalPhone)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-red-300 bg-white px-4 text-sm font-medium text-red-900"
            data-testid="emergency-call-hospital"
          >
            Call hospital{data.hospitalName ? ` (${data.hospitalName})` : ""}
          </a>
        )}
        {data.hospitalMapsUrl && (
          <a
            href={data.hospitalMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-red-800 underline"
            data-testid="emergency-hospital-maps"
          >
            Open hospital in Maps
          </a>
        )}
        {data.policePhone && (
          <a
            href={telHref(data.policePhone)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-red-300 bg-white px-4 text-sm font-medium text-red-900"
            data-testid="emergency-call-police"
          >
            Call local police
          </a>
        )}
        {data.fireExitInstructions?.trim() && (
          <p className="text-sm text-red-950 whitespace-pre-wrap" data-testid="emergency-fire-exit">
            <strong>Fire exit:</strong> {data.fireExitInstructions}
          </p>
        )}
        {data.powerBackupInstructions?.trim() && (
          <p className="text-sm text-red-950 whitespace-pre-wrap" data-testid="emergency-power-backup">
            <strong>Power backup:</strong> {data.powerBackupInstructions}
          </p>
        )}
      </div>
    </section>
  );
}