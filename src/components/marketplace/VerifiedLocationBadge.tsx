import { useTranslation } from '@/hooks/useTranslation';
export default function VerifiedLocationBadge({ verified }: { verified?: boolean }) {
  const { t } = useTranslation();
  if (!verified) return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 text-xs font-medium"
      data-testid="verified-location-badge"
    >
      {t('sweep.verifiedLocation')}
    </span>
  );
}