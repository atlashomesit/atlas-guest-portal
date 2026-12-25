import { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "../api/client";
import GuestGuidebookLocalArea, { type GuidebookLocalPin } from "./GuestGuidebookLocalArea";
import { useIsGuestLinkPage } from "@/utils/guestLinkPage";
import DpdpFiduciaryNotice from "./compliance/DpdpFiduciaryNotice";
import { useTranslation } from "@/hooks/useTranslation";
import { serverReason } from "@/utils/serverReason";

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
  /** CRM-150: bookingRef + signed token enable masked-OTA direct WhatsApp capture inside the guidebook. */
  bookingRef?: string | null;
  token?: string | null;
  guestHasDeliverablePhone?: boolean | null;
  marketingWhatsAppOptIn?: boolean | null;
  /** NOTIF-208: Hide direct-booking marketing opt-in on OTA bookings and name host in DPDP §5 notice. */
  isOtaBooking?: boolean | null;
  hostBrandName?: string | null;
}

/**
 * TASK-4510 / GUEST-141 / CRM-150: Guest-facing digital guidebook — host-authored content,
 * appliance/check-in how-to video clips, and optional masked-OTA WhatsApp contact capture
 * with DPDP-compliant unchecked-by-default repeat-stay offers consent.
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
  bookingRef,
  token,
  guestHasDeliverablePhone,
  isOtaBooking,
  hostBrandName,
}: GuestGuidebookProps) {
  const { t } = useTranslation();
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [fetchedClips, setFetchedClips] = useState<GuidebookVideoClipItem[]>([]);
  const [captureDismissed, setCaptureDismissed] = useState(false);
  const [whatsAppPhone, setWhatsAppPhone] = useState("");
  // DPDP HARD INVARIANT: repeat-stay marketing consent MUST ALWAYS default to unchecked (false).
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [contactSaved, setContactSaved] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  useEffect(() => {
    if (!listingId || (Array.isArray(videoClips) && videoClips.length > 0)) return;
    let cancelled = false;
    fetch(buildApiUrl(`/api/public/listings/${listingId}/guidebook-videos`), {
      headers: getApiHeaders(),
    })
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
    { id: "appliances", title: t("guidebook.appliancesTitle"), emoji: "🔧", content: appliances },
    { id: "wifi-help", title: t("guidebook.wifiTroubleshootingTitle"), emoji: "📶", content: wifiTroubleshooting },
    { id: "trash", title: t("guidebook.trashParkingTitle"), emoji: "🅿️", content: trashParking },
    { id: "checkout", title: t("guidebook.checkoutProcessTitle"), emoji: "✓", content: checkoutChecklist },
    { id: "food", title: t("guidebook.localRecommendationsTitle"), emoji: "🍽️", content: foodThingsToDo },
  ].filter((s) => s.content?.trim());

  const hasLocal = Array.isArray(localAreaPins) && localAreaPins.length > 0;
  const hasVideos = clips.length > 0;
  // A booking page opened from a message carries no offers, on the card's title or as a tick box.
  const isGuestLinkPage = useIsGuestLinkPage();
  const showWhatsAppCard = Boolean(bookingRef && token) && guestHasDeliverablePhone === false && !captureDismissed;

  const handleSaveDirectContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingRef || !token || savingContact) return;
    const trimmedPhone = whatsAppPhone.trim();
    const digits = trimmedPhone.replace(/\D/g, "");
    if (digits.length < 10) {
      setContactError(t("guidebook.invalidWhatsAppError"));
      return;
    }
    setSavingContact(true);
    setContactError(null);
    try {
      const url = buildApiUrl(
        `/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/direct-contact?t=${encodeURIComponent(token)}`,
      );
      const res = await fetch(url, {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          guestPhone: trimmedPhone,
          marketingWhatsAppOptIn: isOtaBooking === true ? false : marketingOptIn,
          token,
        }),
      });
      if (!res.ok) {
        setContactError(serverReason(await res.json().catch(() => null)) ?? t("guidebook.saveWhatsAppError"));
        return;
      }
      setContactSaved(true);
    } catch {
      setContactError(t("guidebook.saveWhatsAppRetryError"));
    } finally {
      setSavingContact(false);
    }
  };

  if (sections.length === 0 && !hasLocal && !hasVideos && !showWhatsAppCard) return null;

  const hasGuidebookContent = sections.length > 0 || hasLocal || hasVideos;

  return (
    <div className="space-y-4">
      {showWhatsAppCard && (
        <div
          className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4"
          data-testid="guidebook-whatsapp-capture-card"
        >
          <div className="flex items-start justify-between gap-2 mb-2">
            <div>
              <h3 className="text-sm font-semibold text-text-primary">
                {t(isGuestLinkPage ? "guestLink.whatsAppCardTitle" : "guidebook.whatsAppCardTitle")}
              </h3>
              <p className="text-xs text-text-secondary mt-0.5">
                {t("guidebook.whatsAppCardSubtitle")}
              </p>
            </div>
            <button
              type="button"
              aria-label={t("guidebook.dismissWhatsAppAria")}
              onClick={() => setCaptureDismissed(true)}
              className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-lg text-text-muted hover:text-text-primary"
            >
              ✕
            </button>
          </div>

          {contactSaved ? (
            <p className="text-xs font-medium text-emerald-800" data-testid="guidebook-whatsapp-saved">
              {t("guidebook.whatsAppSaved")}
            </p>
          ) : (
            <form onSubmit={(e) => void handleSaveDirectContact(e)} className="space-y-2.5">
              <div>
                <label htmlFor="guidebook-whatsapp-phone" className="block text-xs font-medium text-text-primary mb-1">
                  {t("guidebook.whatsAppPhoneLabel")}
                </label>
                <input
                  id="guidebook-whatsapp-phone"
                  data-testid="guidebook-whatsapp-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={whatsAppPhone}
                  onChange={(e) => {
                    setWhatsAppPhone(e.target.value);
                    if (contactError) setContactError(null);
                  }}
                  placeholder={t("guidebook.whatsAppPhonePlaceholder", {
                    sample1: "98765 43210",
                    sample2: "+44 7911 123456",
                  })}
                  className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                />
              </div>

              {isOtaBooking !== true && !isGuestLinkPage && (
                <label
                  htmlFor="guidebook-marketing-optin"
                  className="flex items-start gap-2.5 min-h-[44px] py-1 cursor-pointer select-none"
                >
                  <input
                    id="guidebook-marketing-optin"
                    data-testid="guidebook-marketing-optin"
                    type="checkbox"
                    checked={marketingOptIn}
                    onChange={(e) => setMarketingOptIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-subtle text-brand-primary focus:ring-2 focus:ring-brand-primary"
                  />
                  <span className="text-xs text-text-secondary leading-relaxed">
                    {t("guidebook.marketingOptInLabel")}
                  </span>
                </label>
              )}

              {contactError && (
                <p role="alert" className="text-xs text-red-700">
                  {contactError}
                </p>
              )}

              <DpdpFiduciaryNotice
                hostName={hostBrandName}
                includesIdRetention={false}
                testId="guidebook-dpdp-notice"
              />

              <button
                type="submit"
                data-testid="guidebook-whatsapp-submit"
                disabled={savingContact}
                className="w-full sm:w-auto min-h-[44px] rounded-lg bg-brand-primary px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
              >
                {savingContact ? t("guidebook.saving") : t("guidebook.saveWhatsAppBtn")}
              </button>
            </form>
          )}
        </div>
      )}

      {hasGuidebookContent && (
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5" data-testid="guest-guidebook">
          <h2 className="text-sm font-semibold text-text-primary mb-3">📚 {t("guidebook.heading")}</h2>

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
                🎥 {t("guidebook.quickHowToVideos")}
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
      )}
    </div>
  );
}
