import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import SEO from "../components/SEO";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import OptimizedImage from "../components/ui/OptimizedImage";
import { Typography } from "../components/ui/Typography";
import { GOOGLE_MAPS_API_KEY } from "../config/googleMaps";
import { getTenantOverrides } from "../tenant/tenantOverrides";
import { getTenantBrandName, isMarketplaceSite } from "../tenant/displayBrand";
import { getTenantContext } from "../tenant/tenantContext";
import MultiPinMap, { type MapPin } from "../components/map/MultiPinMap";
import MarketplaceLocationView from "../components/marketplace/MarketplaceLocationView";
import { usePropertyListings } from "../hooks/usePropertyListings";
import { useTenantListings } from "../hooks/useTenantListings";
import { collectListingCities, formatCityList } from "../utils/listingCities";
import { buildGoogleMapsHref } from "../utils/mapsUrl";
import { useTranslation } from '@/hooks/useTranslation';

const MAP_SCRIPT_ID = "atlas-homestays-google-maps-script";
const FALLBACK_STATIC_MAP_URL = "/images/static-map-preview.svg";

type MapStatus = "loading" | "ready" | "failed";

const TenantLocationPage = () => {
  const { t } = useTranslation();
  const tenant = getTenantContext();
  const overrides = getTenantOverrides(tenant?.slug);
  // TL-GUEST: API-sourced location (set by host via admin picker) wins over the static override.
  const mapLocation = tenant?.mapLocation ?? overrides.mapLocation;
  const locationContent = useMemo(() => {
    const fallback = overrides.locationContent;
    const fromApi = tenant?.locationContent;
    if (!fallback && !fromApi) return undefined;
    return {
      subtitle: fromApi?.subtitle ?? fallback?.subtitle,
      transport: fromApi?.transport?.length ? fromApi.transport : fallback?.transport,
      nearbyAmenities: fromApi?.nearbyAmenities?.length
        ? fromApi.nearbyAmenities
        : fallback?.nearbyAmenities,
      landmarks: fromApi?.landmarks?.length ? fromApi.landmarks : fallback?.landmarks,
    };
  }, [overrides.locationContent, tenant?.locationContent]);
  const tenantName = getTenantBrandName();

  // TL-PROP: aggregate per-property pins. When the tenant has 2+ properties with lat/lng,
  // we render a multi-pin map; otherwise we fall back to the single tenant pin below.
  const { listingsById } = usePropertyListings();
  const propertyPins = useMemo<MapPin[]>(() => {
    const seen = new Map<number, MapPin>();
    for (const l of Object.values(listingsById)) {
      const lat = typeof l.latitude === "number" ? l.latitude : null;
      const lng = typeof l.longitude === "number" ? l.longitude : null;
      if (lat == null || lng == null) continue;
      const propertyId = l.propertyId;
      if (propertyId == null) continue;
      if (seen.has(propertyId)) continue;
      seen.set(propertyId, {
        id: `property-${l.propertyId}`,
        lat,
        lng,
        title: l.propertyName?.trim() || t('sweep.property', { propertyId: l.propertyId }),
        subtitle: l.propertyAddress ?? undefined,
      });
    }
    return Array.from(seen.values());
  }, [listingsById]);
  const useMultiPin = propertyPins.length >= 2;

  // GUEST-061: the contact card below names the tenant's registered address (one city). When the homes
  // are in several cities, say where they are so the page never reads as if every home is at that address.
  const { properties: tenantProperties } = useTenantListings();
  const homeCities = useMemo(() => collectListingCities(tenantProperties), [tenantProperties]);
  const homeCitiesLine = homeCities.length >= 2 ? formatCityList(homeCities) : null;

  const [mapStatus, setMapStatus] = useState<MapStatus>("loading");
  const [, setErrorDetails] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const hasInitializedMap = useRef(false);
  const apiKey = GOOGLE_MAPS_API_KEY;

  const staticMapUrl = useMemo(() => {
    if (!mapLocation) return FALLBACK_STATIC_MAP_URL;
    return apiKey
      ? `https://maps.googleapis.com/maps/api/staticmap?center=${mapLocation.lat},${mapLocation.lng}&zoom=${mapLocation.zoom ?? 15}&size=800x420&scale=2&markers=color:red%7C${mapLocation.lat},${mapLocation.lng}&key=${apiKey}`
      : FALLBACK_STATIC_MAP_URL;
  }, [apiKey, mapLocation]);

  const logMapFailure = (message: string, detail?: unknown) => {
    console.error(`[LocationPage] ${message}`, detail);
  };

  const initializeMap = useCallback(() => {
    if (hasInitializedMap.current) return;
    if (!mapLocation) throw new Error("No map coordinates configured for this tenant");

    const mapContainer = mapContainerRef.current;
    if (!window.google?.maps?.Map || !window.google.maps.Marker) {
      throw new Error("Google Maps library unavailable after script load");
    }
    if (!mapContainer) {
      throw new Error("Map container missing during initialization");
    }

    mapContainer.innerHTML = "";

    const map = new window.google.maps.Map(mapContainer, {
      center: { lat: mapLocation.lat, lng: mapLocation.lng },
      zoom: mapLocation.zoom ?? 15,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    });

    new window.google.maps.Marker({
      position: { lat: mapLocation.lat, lng: mapLocation.lng },
      map,
      title: mapLocation.markerLabel ?? tenantName,
    });

    hasInitializedMap.current = true;
    setMapStatus("ready");
  }, [mapLocation, tenantName]);

  useEffect(() => {
    setMapStatus("loading");
    setErrorDetails(null);
    hasInitializedMap.current = false;

    // TL-PROP: when MultiPinMap is rendering, the single-pin container is unmounted —
    // skip the legacy script-loading path entirely.
    if (useMultiPin) return;

    if (!mapLocation) {
      setMapStatus("failed");
      return;
    }

    if (!apiKey) {
      logMapFailure("Google Maps API key is missing");
      setMapStatus("failed");
      return;
    }

    if (window.google?.maps) {
      try {
        initializeMap();
      } catch (err) {
        logMapFailure("Failed to initialize Google Maps with an existing library", err);
        setMapStatus("failed");
      }
      return;
    }

    const existingScript = document.getElementById(MAP_SCRIPT_ID);
    if (existingScript) existingScript.remove();

    const script = document.createElement("script");
    script.id = MAP_SCRIPT_ID;
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}`;

    const handleLoad = () => {
      try {
        initializeMap();
      } catch (err) {
        logMapFailure("Google Maps library loaded but initialization failed", err);
        setMapStatus("failed");
      }
    };

    const handleError = (event: ErrorEvent | Event) => {
      if (import.meta.env.DEV) console.log("[LocationPage] Map script failed, switching to static preview");
      logMapFailure("Failed to load Google Maps script", event);
      setMapStatus("failed");
    };

    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);
    document.head.appendChild(script);

    const loadTimeout = window.setTimeout(() => {
      if (!hasInitializedMap.current) {
        logMapFailure("Google Maps script timed out, switching to static preview");
        setMapStatus("failed");
      }
    }, 8000);

    return () => {
      window.clearTimeout(loadTimeout);
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleError);
    };
  }, [apiKey, retryCount, mapLocation, useMultiPin, initializeMap]);

  return (
    <div className="px-4 md:px-10 lg:px-20 pt-8 pb-24 sm:py-12 lg:py-16 bg-bg-muted">
      <SEO
        title={t('sweep.locationNeighborhood', { tenantName })}
        description={`Discover the neighborhood, access routes, and nearby essentials for ${tenantName}.`}
      />

      <div className="max-w-6xl mx-auto space-y-6 sm:space-y-10">
        <header className="space-y-2 sm:space-y-3 text-center">
          <Typography as="h1" variant="h1" className="text-text-primary">
            {t('sweep.locationNeighborhood2')}
          </Typography>
          {locationContent?.subtitle && (
            <Typography className="text-text-muted text-base sm:text-lg">
              {locationContent.subtitle}
            </Typography>
          )}
        </header>

        {useMultiPin ? (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface overflow-hidden shadow-level2">
            <div className="p-4 sm:p-5 border-b border-border-subtle space-y-1">
              <Typography as="p" className="text-text-primary font-semibold">{t('sweep.ourProperties', { length: propertyPins.length })}</Typography>
              <Typography className="text-text-muted text-sm">
                {t('sweep.clickAPinForDetailsEach')}
              </Typography>
            </div>
            <MultiPinMap pins={propertyPins} height={420} />
          </div>
        ) : mapLocation ? (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface overflow-hidden shadow-level2">
            <div className="relative bg-bg-surface overflow-hidden">
              <div className="relative h-[280px] md:h-[420px]">
                <div
                  aria-busy={mapStatus === "loading"}
                  aria-live="polite"
                  className={`absolute inset-0 ${mapStatus === "failed" ? "pointer-events-none opacity-0" : "opacity-100"}`}
                  ref={mapContainerRef}
                />

                {mapStatus === "loading" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[color:color-mix(in_srgb,var(--bg-surface)_90%,transparent)]">
                    <div className="h-24 w-24 rounded-full bg-[color:color-mix(in_srgb,var(--border-subtle)_70%,transparent)]" aria-hidden />
                    <div className="space-y-2 text-center px-6">
                      <Typography as="p" className="text-text-primary font-semibold">
                        {t('sweep.loadingMap')}
                      </Typography>
                      <Typography className="text-text-muted">{t('sweep.fetchingDirectionsAndLandmarksAround', { tenantName })}</Typography>
                    </div>
                  </div>
                )}

                {mapStatus === "failed" && (
                  <div className="absolute inset-0 flex flex-col gap-4 items-center justify-center bg-bg-surface text-center p-6">
                    {staticMapUrl !== FALLBACK_STATIC_MAP_URL && (
                      <OptimizedImage
                        alt={t('sweep.staticMapPreviewOf', { tenantName })}
                        className="h-[180px] w-full object-cover md:h-[240px]"
                        src={staticMapUrl}
                        wrapperClassName="w-full max-w-2xl rounded-xl overflow-hidden border border-border-subtle"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                          logMapFailure("Static map preview failed to load", event);
                        }}
                      />
                    )}

                    <div className="space-y-2 max-w-xl">
                      <Typography as="p" className="text-text-primary font-semibold">
                        {t('sweep.viewOnGoogleMaps')}
                      </Typography>
                      <Typography className="text-text-muted">
                        {t('sweep.clickBelowToOpenOurLocation')}
                      </Typography>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 items-center w-full sm:w-auto">
                      <Button className="w-full sm:w-auto min-h-[44px]" onClick={() => setRetryCount((c) => c + 1)}>{t('sweep.retryLoadingMap')}</Button>
                      {(() => {
                        const pinMapsHref = buildGoogleMapsHref({
                          latitude: mapLocation.lat,
                          longitude: mapLocation.lng,
                          propertyName: tenantName,
                        });
                        if (!pinMapsHref) return null;
                        return (
                          <a
                            className="rb-button rb-button--secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center"
                            href={pinMapsHref}
                            rel="noopener noreferrer"
                            target="_blank"
                          >
                            {t('confirmation.openInGoogleMaps')}
                          </a>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          // DESIGN-031: never show an internal "not configured" error to guests — degrade to
          // legalContactPack address/contact (and optional Maps search) when pins are missing.
          <Card className="space-y-4 py-10 px-6 text-center" data-testid="location-contact-fallback">
            <Typography as="h2" variant="h2" className="text-text-primary">
              {t('sweep.whereToFindUs')}
            </Typography>
            {(() => {
              const pack = tenant?.legalContactPack;
              const addressParts = [
                pack?.registeredAddress,
                pack?.city,
                pack?.state,
                pack?.pincode,
              ]
                .map((p) => (typeof p === "string" ? p.trim() : ""))
                .filter(Boolean);
              const addressLine = addressParts.join(", ");
              const phone = pack?.contactPhone?.trim();
              const email = pack?.contactEmail?.trim();
              const fallbackMapsHref = buildGoogleMapsHref({
                propertyAddress: addressLine,
                propertyName: tenantName,
              });
              return (
                <div className="space-y-3 max-w-xl mx-auto">
                  {addressLine ? (
                    <Typography className="text-text-primary font-semibold">{addressLine}</Typography>
                  ) : (
                    <Typography className="text-text-muted">{t('sweep.exactMapPinsArenTPublished', { tenantName })}</Typography>
                  )}
                  {homeCitiesLine && (
                    <Typography className="text-text-muted" data-testid="location-home-cities">{t('sweep.ourHomesAreInOpenA', { homeCitiesLine })}</Typography>
                  )}
                  {(phone || email) && (
                    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-text-muted">
                      {phone ? (
                        <a
                          href={`tel:${phone.replace(/\s+/g, "")}`}
                          className="inline-flex min-h-[44px] items-center justify-center px-2 font-medium text-brand-primary underline underline-offset-2"
                        >
                          {phone}
                        </a>
                      ) : null}
                      {phone && email ? <span aria-hidden="true">·</span> : null}
                      {email ? (
                        <a
                          href={`mailto:${email}`}
                          className="inline-flex min-h-[44px] items-center justify-center px-2 font-medium text-brand-primary underline underline-offset-2 break-all"
                        >
                          {email}
                        </a>
                      ) : null}
                    </div>
                  )}
                  {fallbackMapsHref ? (
                    <div className="flex flex-col sm:flex-row gap-3 items-center justify-center pt-2">
                      <a
                        className="rb-button rb-button--secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center"
                        href={fallbackMapsHref}
                        rel="noopener noreferrer"
                        target="_blank"
                      >
                        {t('sweep.searchOnGoogleMaps')}
                      </a>
                    </div>
                  ) : null}
                </div>
              );
            })()}
          </Card>
        )}

        {locationContent && (
          <>
            {(locationContent.transport?.length || locationContent.nearbyAmenities?.length) ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {locationContent.transport?.length ? (
                  <Card className="space-y-3 h-full">
                    <Typography as="h2" variant="h2" className="text-text-primary">
                      {t('sweep.transportOptions')}
                    </Typography>
                    <div className="space-y-3">
                      {locationContent.transport.map((item) => (
                        <div key={item.title} className="space-y-1">
                          <Typography as="h3" variant="h3" className="text-text-primary">
                            {item.title}
                          </Typography>
                          <Typography className="text-text-muted">{item.details}</Typography>
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}

                {locationContent.nearbyAmenities?.length ? (
                  <Card className="space-y-3 h-full">
                    <Typography as="h2" variant="h2" className="text-text-primary">
                      {t('sweep.nearbyAmenities')}
                    </Typography>
                    <div className="space-y-3">
                      {locationContent.nearbyAmenities.map((item) => (
                        <div key={item.title} className="space-y-1">
                          <Typography as="h3" variant="h3" className="text-text-primary">
                            {item.title}
                          </Typography>
                          <Typography className="text-text-muted">{item.details}</Typography>
                        </div>
                      ))}
                    </div>
                  </Card>
                ) : null}
              </div>
            ) : null}

            {locationContent.landmarks?.length ? (
              <Card className="space-y-3">
                <Typography as="h2" variant="h2" className="text-text-primary">
                  {t('sweep.landmarksProximity')}
                </Typography>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {locationContent.landmarks.map((item) => (
                    <div key={item.title} className="space-y-1">
                      <Typography as="h3" variant="h3" className="text-text-primary">
                        {item.title}
                      </Typography>
                      <Typography className="text-text-muted">{item.details}</Typography>
                    </div>
                  ))}
                </div>
              </Card>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
};

const LocationPage = () => {
  const location = useLocation();
  const isMarketplace = isMarketplaceSite() || (location.search ?? "").includes("brand=atlastays");
  if (isMarketplace) {
    return <MarketplaceLocationView />;
  }
  return <TenantLocationPage />;
};

export default LocationPage;
