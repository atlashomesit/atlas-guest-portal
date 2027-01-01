import { useMemo, useState } from "react";
import { useTranslation } from '@/hooks/useTranslation';

export interface RoomTaggedPhoto {
  id: string;
  url: string;
  caption?: string;
  roomLabel: string;
  bedSetupLabel?: string;
}

export interface RoomTaggedPhotoGalleryProps {
  photos: RoomTaggedPhoto[];
}

export default function RoomTaggedPhotoGallery({ photos }: RoomTaggedPhotoGalleryProps) {
  const { t } = useTranslation();
  const rooms = useMemo(() => {
    const set = new Set<string>();
    for (const p of photos) {
      if (p.roomLabel.trim()) set.add(p.roomLabel.trim());
    }
    return ["All rooms", ...Array.from(set)];
  }, [photos]);

  const [selectedRoom, setSelectedRoom] = useState("All rooms");
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Record<string, boolean>>({});

  const visiblePhotos = useMemo(() => {
    if (selectedRoom === "All rooms") return photos;
    return photos.filter((p) => p.roomLabel.trim() === selectedRoom);
  }, [photos, selectedRoom]);

  if (photos.length === 0) return null;

  return (
    <section
      data-testid="clu041-room-tagged-gallery"
      aria-label={t('sweep.roomByRoomVillaPhotoGallery')}
      className="space-y-4"
    >
      <div
        role="tablist"
        aria-label={t('sweep.filterPhotosByRoom')}
        className="flex flex-nowrap sm:flex-wrap gap-2 overflow-x-auto pb-1 -mx-1 px-1"
      >
        {rooms.map((room) => {
          const active = selectedRoom === room;
          return (
            <button
              key={room}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedRoom(room)}
              className={`min-h-[44px] rounded-full px-4 py-2 text-[13px] font-semibold transition-colors border whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand,#c2410c)] focus-visible:ring-offset-2 ${
                active
                  ? "bg-text-primary text-bg-surface border-text-primary shadow-sm"
                  : "bg-bg-surface text-text-secondary border-border-default hover:border-text-primary hover:text-text-primary"
              }`}
            >
              {room}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visiblePhotos.map((photo) => (
          <figure
            key={photo.id}
            className="group m-0 bg-bg-surface border border-border-subtle rounded-xl overflow-hidden shadow-level1 transition-shadow hover:shadow-md flex flex-col"
          >
            <div className="aspect-[4/3] w-full overflow-hidden bg-bg-muted">
              {brokenPhotoIds[photo.id] ? (
                <div
                  role="img"
                  aria-label={photo.caption || photo.roomLabel}
                  data-testid={`room-tagged-photo-fallback-${photo.id}`}
                  className="flex h-full w-full items-center justify-center bg-bg-muted text-xs text-text-muted"
                >
                  {photo.roomLabel}
                </div>
              ) : (
                <img
                  src={photo.url}
                  alt={photo.caption || `${photo.roomLabel}${photo.bedSetupLabel ? ` — ${photo.bedSetupLabel}` : ""}`}
                  width={640}
                  height={480}
                  loading="lazy"
                  decoding="async"
                  onError={() =>
                    setBrokenPhotoIds((prev) => (prev[photo.id] ? prev : { ...prev, [photo.id]: true }))
                  }
                  className="w-full h-full object-cover block transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                />
              )}
            </div>
            <figcaption className="px-3.5 py-3 flex-1 flex flex-col gap-1">
              <div className="font-semibold text-sm text-text-primary">{photo.roomLabel}</div>
              {photo.bedSetupLabel && (
                <div className="text-xs font-medium text-[var(--brand,#c2410c)]">
                  {photo.bedSetupLabel}
                </div>
              )}
              {photo.caption && (
                <div className="text-xs text-text-muted mt-0.5 leading-relaxed">{photo.caption}</div>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
