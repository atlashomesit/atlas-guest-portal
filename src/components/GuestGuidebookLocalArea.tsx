import { useMemo, useState } from "react";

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

function mapsDirectionsUrl(pin: GuidebookLocalPin, fallbackLat?: number, fallbackLng?: number) {
  if (pin.mapsUrl?.startsWith("http")) return pin.mapsUrl;
  if (pin.latitude != null && pin.longitude != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${pin.latitude},${pin.longitude}`;
  }
  if (fallbackLat != null && fallbackLng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pin.name)}&query_place_id=&center=${fallbackLat},${fallbackLng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pin.name)}`;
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
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>("All");
  const visible = useMemo(() => {
    const list = pins.filter((p) => p.name?.trim());
    if (filter === "All") return list;
    return list.filter((p) => p.category?.toLowerCase() === filter.toLowerCase());
  }, [pins, filter]);

  if (visible.length === 0) return null;

  return (
    <section className="mt-4 border-t border-border-subtle pt-4" data-testid="guidebook-local-area">
      <h3 className="text-sm font-semibold text-text-primary mb-2">Local area</h3>
      <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Filter local places">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setFilter(c)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
              filter === c ? "bg-bg-inverse text-text-inverse border-transparent" : "border-border-subtle text-text-secondary"
            }`}
          >
            {c}
          </button>
        ))}
      </div>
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
              Directions
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}