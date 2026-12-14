import { useTranslation } from '@/hooks/useTranslation';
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
  const { t } = useTranslation();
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
        {t('sweep.safetyEmergency')}
      </h2>
      <div className="flex flex-col gap-3">
        {data.caretakerPhone && (
          <a
            href={telHref(data.caretakerPhone)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-red-700 px-4 text-sm font-medium text-white"
            data-testid="emergency-call-caretaker"
          >
            {t('sweep.callCaretaker')}
          </a>
        )}
        {data.hospitalPhone && (
          <a
            href={telHref(data.hospitalPhone)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-red-300 bg-white px-4 text-sm font-medium text-red-900"
            data-testid="emergency-call-hospital"
          >
            {t('sweep.callHospital')}{data.hospitalName ? ` (${data.hospitalName})` : ""}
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
            {t('sweep.openHospitalInMaps')}
          </a>
        )}
        {data.policePhone && (
          <a
            href={telHref(data.policePhone)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-red-300 bg-white px-4 text-sm font-medium text-red-900"
            data-testid="emergency-call-police"
          >
            {t('sweep.callLocalPolice')}
          </a>
        )}
        {data.fireExitInstructions?.trim() && (
          <p className="text-sm text-red-950 whitespace-pre-wrap" data-testid="emergency-fire-exit">
            <strong>{t('sweep.fireExit')}</strong> {data.fireExitInstructions}
          </p>
        )}
        {data.powerBackupInstructions?.trim() && (
          <p className="text-sm text-red-950 whitespace-pre-wrap" data-testid="emergency-power-backup">
            <strong>{t('sweep.powerBackup')}</strong> {data.powerBackupInstructions}
          </p>
        )}
      </div>
    </section>
  );
}