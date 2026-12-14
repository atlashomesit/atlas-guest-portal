import {
  DEFAULT_MARKETPLACE_AMENITY_PILLS,
  parseSelectedAmenities,
  serverAccessibilityCodeFor,
  toggleSelectedAmenity,
} from '@/utils/amenityFilters';
import { useTranslation } from '@/hooks/useTranslation';

/** MKT-105: the accessibility choices of the Filters drawer. Matches only what hosts declared; several together are ANDed. */
export default function AccessibilityFilterCheckboxes({
  selectedAmenity,
  onSelectAmenity,
}: {
  selectedAmenity: string | null;
  onSelectAmenity: (amenity: string | null) => void;
}) {
  const { t } = useTranslation();
  const selected = parseSelectedAmenities(selectedAmenity).map((s) => s.toLowerCase());
  return (
    <fieldset className="mt-3" data-testid="marketplace-accessibility-filters">
      <legend className="text-xs font-semibold text-text-muted uppercase tracking-wider">{t('sweep.accessibilityDeclaredByTheHost')}</legend>
      <div className="flex flex-wrap gap-x-5">
        {DEFAULT_MARKETPLACE_AMENITY_PILLS.filter(({ label }) => serverAccessibilityCodeFor(label)).map(({ label }) => (
          <label key={label} className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4"
              data-testid={`marketplace-amenity-${label.toLowerCase().replace(/\s+/g, '-')}`}
              checked={selected.includes(label.toLowerCase())}
              onChange={() => onSelectAmenity(toggleSelectedAmenity(selectedAmenity, label))}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
