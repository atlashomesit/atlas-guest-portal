import { useEffect, useState } from "react";
import GuestGuidebookLocalArea, { type GuidebookLocalPin } from "./GuestGuidebookLocalArea";

export interface GuidebookVideoClipItem {
  id: number;
  title: string;
  category: string;
  blobUrl: string;
  mimeType: string;
}

interface GuestGuidebookProps {
  listingId?: number;
  appliances?: string | null;
  wifiTroubleshooting?: string | null;
  trashParking?: string | null;
  checkoutChecklist?: string | null;
  foodThingsToDo?: string | null;
  localAreaPins?: GuidebookLocalPin[] | null;
  propertyLatitude?: number;
  propertyLongitude?: number;
  videoClips?: GuidebookVideoClipItem[] | null;
}

/**
 * TASK-4510 / GUEST-141: Guest-facing digital guidebook — host-authored content
 * and appliance/check-in how-to video clips shown on booking confirmation and stay pages.
 */
export default function GuestGuidebook({
  listingId,
  appliances,
  wifiTroubleshooting,
  trashParking,
  checkoutChecklist,
  foodThingsToDo,
  localAreaPins,
  propertyLatitude,
  propertyLongitude,
  videoClips,
}: GuestGuidebookProps) {
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [fetchedClips, setFetchedClips] = useState<GuidebookVideoClipItem[]>([]);

  useEffect(() => {
    if (!listingId || (Array.isArray(videoClips) && videoClips.length > 0)) return;
    let cancelled = false;
    fetch(`/api/public/listings/${listingId}/guidebook-videos`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) setFetchedClips(rows);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [listingId, videoClips]);

  const clips = Array.isArray(videoClips) && videoClips.length > 0 ? videoClips : fetchedClips;

  // Collect non-empty sections
  const sections = [
    { id: "appliances", title: "Appliances & how-tos", emoji: "🔧", content: appliances },
    { id: "wifi-help", title: "Wi-Fi troubleshooting", emoji: "📶", content: wifiTroubleshooting },
    { id: "trash", title: "Trash & parking", emoji: "🅿️", content: trashParking },
    { id: "checkout", title: "Checkout process", emoji: "✓", content: checkoutChecklist },
    { id: "food", title: "Local recommendations", emoji: "🍽️", content: foodThingsToDo },
  ].filter((s) => s.content?.trim());

  const hasLocal = Array.isArray(localAreaPins) && localAreaPins.length > 0;
  const hasVideos = clips.length > 0;
  if (sections.length === 0 && !hasLocal && !hasVideos) return null;

  return (
    <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5" data-testid="guest-guidebook">
      <h2 className="text-sm font-semibold text-text-primary mb-3">📚 Guidebook</h2>

      {/* Accordion-style sections */}
      <div className="space-y-2">
        {sections.map((section) => (
          <div
            key={section.id}
            className="border border-border-subtle rounded-lg overflow-hidden"
          >
            <button
              type="button"
              onClick={() =>
                setExpandedSection(
                  expandedSection === section.id ? null : section.id
                )
              }
              className="w-full px-4 py-3 text-left font-medium text-sm text-text-primary hover:bg-bg-hover transition-colors flex items-center justify-between"
              data-testid={`guidebook-section-${section.id}`}
            >
              <span>
                {section.emoji} {section.title}
              </span>
              <span
                className={`text-xs text-text-muted transition-transform ${
                  expandedSection === section.id ? "rotate-180" : ""
                }`}
              >
                ▼
              </span>
            </button>

            {expandedSection === section.id && (
              <div className="px-4 py-3 bg-bg-hover border-t border-border-subtle">
                <p className="text-sm text-text-primary whitespace-pre-wrap">
                  {section.content}
                </p>
              </div>
            )}
          </div>
        ))}
      </div>
      {hasVideos && (
        <div className="mt-4 space-y-3" data-testid="guidebook-video-clips">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-text-muted">
            🎥 Quick How-To Video Clips
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {clips.map((clip) => (
              <div
                key={clip.id}
                className="rounded-xl border border-border-subtle bg-bg-hover p-3 space-y-2"
                data-testid={`guidebook-video-${clip.id}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-text-primary truncate">{clip.title}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-bg-surface border border-border-subtle text-text-muted shrink-0">
                    {clip.category}
                  </span>
                </div>
                <video
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full rounded-lg bg-black max-h-56"
                >
                  <source src={clip.blobUrl} type={clip.mimeType} />
                </video>
              </div>
            ))}
          </div>
        </div>
      )}
      {hasLocal && (
        <GuestGuidebookLocalArea
          pins={localAreaPins!}
          propertyLatitude={propertyLatitude}
          propertyLongitude={propertyLongitude}
        />
      )}
    </div>
  );
}
