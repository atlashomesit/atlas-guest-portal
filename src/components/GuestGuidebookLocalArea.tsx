import { useMemo, useState } from "react";
import { useTranslation } from '@/hooks/useTranslation';

export type GuidebookLocalPin = {
  id: string;
  category: string;
  name: string;
  latitude?: number | null;
  longitude?: number | null;
  mapsUrl?: string | null;
  distanceKm?: number | null;
};

const CATEGORIES = ["All", "ATM", "Pharmacy", "Grocery", "Dining", "Transit"] as const;

function sanitizeExternalMapsUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

function mapsDirectionsUrl(pin: GuidebookLocalPin, fallbackLat?: number, fallbackLng?: number) {
  const safe = sanitizeExternalMapsUrl(pin.mapsUrl);
  if (safe) return safe;
  if (pin.latitude != null && pin.longitude != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${pin.latitude},${pin.longitude}`;
  }
  if (fallbackLat != null && fallbackLng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pin.name)}&query_place_id=&center=${fallbackLat},${fallbackLng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pin.name)}`;
}

function projectPins(
  pins: GuidebookLocalPin[],
  propertyLatitude?: number,
  propertyLongitude?: number
) {
  const withCoords = pins.filter((p) => p.latitude != null && p.longitude != null);
  if (withCoords.length === 0) {
    return pins.map((pin, idx) => {
      const angle = (idx / Math.max(pins.length, 1)) * Math.PI * 2;
      return {
        pin,
        xPct: 50 + Math.cos(angle) * 28,
        yPct: 50 + Math.sin(angle) * 28,
      };
    });
  }
  const lats = withCoords.map((p) => p.latitude as number);
  const lngs = withCoords.map((p) => p.longitude as number);
  if (propertyLatitude != null) lats.push(propertyLatitude);
  if (propertyLongitude != null) lngs.push(propertyLongitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const latSpan = Math.max(maxLat - minLat, 0.004);
  const lngSpan = Math.max(maxLng - minLng, 0.004);

  return pins.map((pin, idx) => {
    if (pin.latitude != null && pin.longitude != null) {
      const xPct = 14 + ((pin.longitude - minLng) / lngSpan) * 72;
      const yPct = 86 - ((pin.latitude - minLat) / latSpan) * 72;
      return { pin, xPct, yPct };
    }
    const angle = (idx / Math.max(pins.length, 1)) * Math.PI * 2;
    return {
      pin,
      xPct: 50 + Math.cos(angle) * 30,
      yPct: 50 + Math.sin(angle) * 30,
    };
  });
}

export default function GuestGuidebookLocalArea({
  pins,
  propertyLatitude,
  propertyLongitude,
}: {
  pins: GuidebookLocalPin[];
  propertyLatitude?: number;
  propertyLongitude?: number;
}) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>("All");
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const list = pins.filter((p) => p.name?.trim());
    if (filter === "All") return list;
    return list.filter((p) => p.category?.toLowerCase() === filter.toLowerCase());
  }, [pins, filter]);

  const projected = useMemo(
    () => projectPins(visible, propertyLatitude, propertyLongitude),
    [visible, propertyLatitude, propertyLongitude]
  );

  const selectedPin = useMemo(
    () => visible.find((p) => p.id === selectedPinId) ?? visible[0] ?? null,
    [visible, selectedPinId]
  );

  if (pins.filter((p) => p.name?.trim()).length === 0) return null;

  return (
    <section className="mt-4 border-t border-border-subtle pt-4" data-testid="guidebook-local-area">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className="text-sm font-semibold text-text-primary">{t('sweep.localArea')}</h3>
        <div className="inline-flex rounded-lg border border-border-subtle p-0.5" role="group" aria-label={t('sweep.localAreaViewMode')}>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            aria-pressed={viewMode === "list"}
            data-testid="guidebook-view-list"
            className={`px-2.5 py-1 rounded-md text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-1 ${
              viewMode === "list" ? "bg-bg-inverse text-text-inverse" : "text-text-secondary"
            }`}
          >
            {t('searchPage.list')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode("map")}
            aria-pressed={viewMode === "map"}
            data-testid="guidebook-view-map"
            className={`px-2.5 py-1 rounded-md text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-1 ${
              viewMode === "map" ? "bg-bg-inverse text-text-inverse" : "text-text-secondary"
            }`}
          >
            {t('sweep.mapView')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label={t('sweep.filterLocalPlaces')}>
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilter(c)}
            aria-pressed={filter === c}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-1 ${
              filter === c ? "bg-bg-inverse text-text-inverse border-transparent" : "border-border-subtle text-text-secondary"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="text-xs text-text-muted">{t('sweep.noPlacesAddedYet', { filter })}</p>
      ) : viewMode === "map" ? (
        <div className="space-y-3" data-testid="guidebook-map-view">
          <div
            className="relative w-full h-56 rounded-xl border border-border-subtle bg-bg-hover overflow-hidden"
            role="region"
            aria-label={t('sweep.interactiveNeighborhoodMap')}
          >
            <svg className="absolute inset-0 w-full h-full opacity-25 pointer-events-none" aria-hidden="true">
              <defs>
                <pattern id="guidebook-grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path d="M 32 0 L 0 0 0 32" fill="none" stroke="currentColor" strokeWidth="0.75" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#guidebook-grid)" />
            </svg>
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-bg-surface border border-border-subtle text-[10px] font-semibold text-text-primary shadow-sm"
              style={{ left: "50%", top: "50%" }}
              title={t('sweep.propertyLocation')}
            >
              {t('sweep.stay')}
            </div>
            {projected.map(({ pin, xPct, yPct }) => {
              const isSelected = selectedPin?.id === pin.id;
              return (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => setSelectedPinId(pin.id)}
                  data-testid={`guidebook-map-pin-${pin.id}`}
                  aria-label={`${pin.name} (${pin.category})`}
                  aria-pressed={isSelected}
                  style={{ left: `${xPct}%`, top: `${yPct}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 px-2 py-1 rounded-full text-[11px] font-semibold border shadow-sm transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-1 ${
                    isSelected
                      ? "bg-bg-inverse text-text-inverse border-transparent scale-105 z-10"
                      : "bg-bg-surface text-text-primary border-border-subtle hover:scale-105"
                  }`}
                >
                  {pin.category}
                </button>
              );
            })}
          </div>
          {selectedPin && (
            <div
              className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-bg-surface px-3 py-2.5 text-sm"
              data-testid="guidebook-map-selected-card"
            >
              <div className="min-w-0">
                <p className="font-medium text-text-primary truncate">{selectedPin.name}</p>
                <p className="text-xs text-text-muted">
                  {selectedPin.category}
                  {selectedPin.distanceKm != null ? ` · ${selectedPin.distanceKm.toFixed(1)} km` : ""}
                </p>
              </div>
              <a
                href={mapsDirectionsUrl(selectedPin, propertyLatitude, propertyLongitude)}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 px-3 py-1.5 rounded-lg bg-bg-inverse text-text-inverse text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-1"
              >
                {t('guidebook.directions')}
              </a>
            </div>
          )}
        </div>
      ) : (
        <ul className="space-y-2">
          {visible.map((pin) => (
            <li key={pin.id} className="flex items-start justify-between gap-2 text-sm">
              <p className="flex-1 text-text-primary">
                <span className="font-medium">{pin.name}</span>
                <span className="text-text-muted"> · {pin.category}</span>
                {pin.distanceKm != null && (
                  <span className="text-text-muted"> · {pin.distanceKm.toFixed(1)} km</span>
                )}
              </p>
              <a
                href={mapsDirectionsUrl(pin, propertyLatitude, propertyLongitude)}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-xs font-medium text-brand-primary"
              >
                {t('guidebook.directions')}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
