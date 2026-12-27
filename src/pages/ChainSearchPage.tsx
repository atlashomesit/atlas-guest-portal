import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { toISODate } from '@/utils/dateRange';
import { formatCurrency } from '@/utils/formatting';
import { clampMin, toEditableInt } from '@/utils/numericInput';
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText, serverReason } from '@/utils/serverReason';

export interface ChainSearchPropertyDto {
  propertyId: number;
  propertyName: string;
  slug?: string | null;
  city: string;
  address?: string | null;
  coverImageUrl?: string | null;
  availableRooms: number;
  totalRooms?: number;
  lowestAllInNightlyRateInr: number | null;
  lowestAllInTotalInr?: number | null;
  /** TASK-1040637: rooms free on these dates that the host has not priced yet. Not sellable, not sold out either. */
  unpricedRooms?: number;
  currency?: string;
}

export interface ChainSearchResponseDto {
  checkIn: string;
  checkOut: string;
  guests: number;
  nights?: number;
  cities: string[];
  properties: ChainSearchPropertyDto[];
}

export interface ChainPropertySearchProps {
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialGuests?: number;
  initialCity?: string;
}

function getDefaultCheckIn(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toISODate(d);
}

function getDefaultCheckOut(): string {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return toISODate(d);
}

export function buildPropertyRoomsHref(
  property: ChainSearchPropertyDto,
  checkIn: string,
  checkOut: string,
  guests: number,
): string {
  const params = new URLSearchParams();
  params.set('propertyId', String(property.propertyId));
  if (checkIn) params.set('checkIn', checkIn);
  if (checkOut) params.set('checkOut', checkOut);
  params.set('guests', String(Math.max(1, guests)));
  return `/search?${params.toString()}`;
}

/** TASK-1040637: how to reach the property when it has free rooms but no price: WhatsApp, else phone or e-mail, else the contact page. */
function PropertyContactLink({ propertyId, propertyName }: { propertyId: number; propertyName: string }) {
  const { t } = useTranslation();
  const tenant = getTenantContext();
  const whatsapp = (tenant?.whatsappBookingPhone ?? '').replace(/\D/g, '');
  const phone = (tenant?.legalContactPack?.contactPhone ?? '').replace(/[^\d+]/g, '');
  const email = tenant?.legalContactPack?.contactEmail?.trim();
  const className = 'inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] rounded-full border border-cta-primary px-4 py-2 text-xs font-semibold text-cta-primary hover:bg-bg-muted transition-colors';
  const testId = `chain-property-contact-${propertyId}`;
  const href = whatsapp
    ? `https://wa.me/${whatsapp.length === 10 ? `91${whatsapp}` : whatsapp}?text=${encodeURIComponent(`Hi, what is the price at ${propertyName}?`)}`
    : phone
      ? `tel:${phone}`
      : email
        ? `mailto:${email}`
        : null;
  return href ? (
    <a href={href} className={className} data-testid={testId}>{t('chainContact.contactProperty')}</a>
  ) : (
    <Link to="/contact" className={className} data-testid={testId}>{t('chainContact.contactProperty')}</Link>
  );
}

export const ChainPropertySearch: React.FC<ChainPropertySearchProps> = ({
  initialCheckIn,
  initialCheckOut,
  initialGuests,
  initialCity,
}) => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [checkIn, setCheckIn] = useState<string>(
    initialCheckIn || searchParams.get('checkIn') || getDefaultCheckIn(),
  );
  const [checkOut, setCheckOut] = useState<string>(
    initialCheckOut || searchParams.get('checkOut') || getDefaultCheckOut(),
  );
  const [guests, setGuests] = useState<number | ''>(() => {
    const raw = initialGuests ?? Number(searchParams.get('guests') || '2');
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 2;
  });
  const effectiveGuests = Math.min(20, clampMin(guests, 1));
  const [selectedCity, setSelectedCity] = useState<string>(
    initialCity ?? searchParams.get('city') ?? '',
  );

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ChainSearchResponseDto | null>(null);

  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const fetchChainAvailability = useCallback(
    async (params: { checkIn: string; checkOut: string; guests: number; city: string }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const requestId = ++requestSeqRef.current;

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (params.checkIn) qs.set('checkIn', params.checkIn);
        if (params.checkOut) qs.set('checkOut', params.checkOut);
        qs.set('guests', String(Math.max(1, params.guests)));
        if (params.city) qs.set('city', params.city);

        const res = await fetch(buildApiUrl(`/api/public/chain/search?${qs.toString()}`), {
          headers: {
            ...getApiHeaders(getTenantContext()?.slug),
            Accept: 'application/json',
          },
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(serverReason(await res.json().catch(() => null)) ?? t('sweep.unableToLoadChainAvailability'));
        }
        const data = (await res.json()) as ChainSearchResponseDto;
        if (requestId !== requestSeqRef.current || controller.signal.aborted) return;
        setResult(data);
      } catch (err) {
        if (requestId !== requestSeqRef.current || controller.signal.aborted) return;
        setError(guestErrorText(err, t('sweep.unableToLoadChainAvailability')));
        setResult(null);
      } finally {
        if (requestId === requestSeqRef.current && !controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    void fetchChainAvailability({ checkIn, checkOut, guests: effectiveGuests, city: selectedCity });
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchChainAvailability, checkIn, checkOut, effectiveGuests, selectedCity]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams();
    if (checkIn) next.set('checkIn', checkIn);
    if (checkOut) next.set('checkOut', checkOut);
    next.set('guests', String(effectiveGuests));
    if (selectedCity) next.set('city', selectedCity);
    setSearchParams(next, { replace: true });
    void fetchChainAvailability({ checkIn, checkOut, guests: effectiveGuests, city: selectedCity });
  };

  const cities = useMemo(() => {
    if (result?.cities && result.cities.length > 0) return result.cities;
    const set = new Set<string>();
    (result?.properties ?? []).forEach((p) => {
      if (p.city) set.add(p.city);
    });
    return Array.from(set).sort();
  }, [result]);

  const displayedProperties = useMemo(() => {
    const props = result?.properties ?? [];
    if (!selectedCity) return props;
    return props.filter((p) => p.city.toLowerCase() === selectedCity.toLowerCase());
  }, [result, selectedCity]);

  return (
    <section
      className="mx-auto max-w-6xl px-4 py-6 sm:py-10 space-y-6"
      data-testid="chain-search-page"
    >
      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900">
          {t('sweep.compareOurProperties')}
        </h1>
        <p className="text-sm text-neutral-600">
          {t('sweep.searchDatesAndGuestsOnceTo')}
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3 rounded-2xl border border-border-subtle bg-bg-surface p-3 sm:p-4 shadow-sm"
        data-testid="chain-search-form"
      >
        <label className="flex flex-col gap-1 text-xs font-semibold text-text-primary min-w-0">
          <span>{t('searchPage.checkIn')}</span>
          <input
            type="date"
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-border-subtle px-2.5 sm:px-3 py-2 text-base sm:text-sm text-text-primary bg-bg-surface"
            data-testid="chain-search-checkin"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-text-primary min-w-0">
          <span>{t('searchPage.checkOut')}</span>
          <input
            type="date"
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-border-subtle px-2.5 sm:px-3 py-2 text-base sm:text-sm text-text-primary bg-bg-surface"
            data-testid="chain-search-checkout"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-text-primary min-w-0">
          <span>{t('searchPage.guests')}</span>
          <input
            type="number"
            min={1}
            max={20}
            value={guests}
            onChange={(e) => setGuests(toEditableInt(e.target.value))}
            onBlur={() => setGuests((prev) => Math.min(20, clampMin(prev, 1)))}
            className="min-h-[44px] w-full rounded-lg border border-border-subtle px-3 py-2 text-base sm:text-sm text-text-primary bg-bg-surface"
            data-testid="chain-search-guests"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-text-primary min-w-0">
          <span>{t('sweep.city')}</span>
          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-border-subtle px-3 py-2 text-base sm:text-sm text-text-primary bg-bg-surface"
            data-testid="chain-search-city-select"
          >
            <option value="">{t('sweep.allCities')}</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        </label>

        <div className="col-span-2 lg:col-span-1 flex items-end">
          <button
            type="submit"
            className="min-h-[44px] w-full rounded-full bg-cta-primary px-4 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] hover:opacity-95 transition-opacity"
            data-testid="chain-search-submit"
          >
            {t('searchPage.search')}
          </button>
        </div>
      </form>

      {cities.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('sweep.filterByCity')} data-testid="chain-city-chips">
          <button
            type="button"
            onClick={() => setSelectedCity('')}
            aria-pressed={selectedCity === ''}
            className={`min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              selectedCity === ''
                ? 'bg-cta-primary text-[var(--text-on-cta)] border-cta-primary'
                : 'bg-bg-surface text-text-primary border-border-subtle hover:bg-bg-muted'
            }`}
            data-testid="chain-city-chip-all"
          >
            {t('sweep.allCities')}
          </button>
          {cities.map((city) => {
            const active = selectedCity.toLowerCase() === city.toLowerCase();
            return (
              <button
                key={city}
                type="button"
                onClick={() => setSelectedCity(city)}
                aria-pressed={active}
                className={`min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-cta-primary text-[var(--text-on-cta)] border-cta-primary'
                    : 'bg-bg-surface text-text-primary border-border-subtle hover:bg-bg-muted'
                }`}
                data-testid={`chain-city-chip-${city.toLowerCase().replace(/\s+/g, '-')}`}
              >
                {city}
              </button>
            );
          })}
        </div>
      )}

      {loading && (
        <div className="py-10 text-center text-sm text-neutral-500" role="status" data-testid="chain-search-loading">
          {t('sweep.checkingLiveAvailabilityAcrossProperties')}
        </div>
      )}

      {!loading && error && (
        <div
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          role="alert"
          data-testid="chain-search-error"
        >
          {error}
        </div>
      )}

      {!loading && !error && displayedProperties.length === 0 && (
        <div
          className="rounded-xl border border-neutral-200 bg-neutral-50 p-8 text-center text-sm text-neutral-600"
          data-testid="chain-search-empty"
        >
          {t('sweep.noPropertiesMatchedYourSelectedFilters')}
        </div>
      )}

      {!loading && !error && displayedProperties.length > 0 && (
        <div
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
          data-testid="chain-search-results"
        >
          {displayedProperties.map((property) => {
            const isAvailable = property.availableRooms > 0 && property.lowestAllInNightlyRateInr != null;
            const href = buildPropertyRoomsHref(property, checkIn, checkOut, effectiveGuests);
            const priceOnRequest = !isAvailable && (property.unpricedRooms ?? 0) > 0;

            return (
              <article
                key={property.propertyId}
                className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-white overflow-hidden shadow-sm"
                data-testid={`chain-property-card-${property.propertyId}`}
              >
                {property.coverImageUrl && (
                  <img
                    src={property.coverImageUrl}
                    alt={property.propertyName}
                    className="h-44 w-full object-cover"
                    loading="lazy"
                  />
                )}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-semibold text-neutral-900">
                        {property.propertyName}
                      </h2>
                      <span className="shrink-0 rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">
                        {property.city}
                      </span>
                    </div>
                    {property.address && (
                      <p className="text-xs text-neutral-500">{property.address}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-neutral-100 pt-3">
                    <div>
                      <span
                        className={`text-xs font-semibold ${
                          priceOnRequest
                            ? 'text-neutral-700'
                            : isAvailable
                            ? property.availableRooms <= 2
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                        data-testid={`chain-property-availability-${property.propertyId}`}
                      >
                        {isAvailable
                          ? `${property.availableRooms} room${property.availableRooms === 1 ? '' : 's'} left`
                          : priceOnRequest
                            ? 'Price on request'
                            : 'Sold out'}
                      </span>
                      {isAvailable && property.lowestAllInNightlyRateInr != null && (
                        <p
                          className="text-sm font-bold text-neutral-900 mt-0.5"
                          data-testid={`chain-property-price-${property.propertyId}`}
                        >
                          {t('bookingWidget.fromPrefix')} {formatCurrency(property.lowestAllInNightlyRateInr, { maximumFractionDigits: 0 })}
                          <span className="text-xs font-normal text-neutral-500"> {t('sweep.nightAllIn')}</span>
                        </p>
                      )}
                    </div>

                    {isAvailable ? (
                      <Link
                        to={href}
                        className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] rounded-full bg-cta-primary px-4 py-2 text-xs font-semibold text-[var(--text-on-cta)] hover:opacity-95 transition-opacity"
                        data-testid={`chain-property-cta-${property.propertyId}`}
                      >
                        {t('sweep.viewRooms')}
                      </Link>
                    ) : priceOnRequest ? (
                      <PropertyContactLink propertyId={property.propertyId} propertyName={property.propertyName} />
                    ) : (
                      <span
                        className="rounded-lg bg-neutral-100 px-3.5 py-2 text-xs font-semibold text-neutral-500"
                        data-testid={`chain-property-soldout-${property.propertyId}`}
                      >
                        {t('bookingWidget.unavailable')}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

const ChainSearchPage: React.FC = () => <ChainPropertySearch />;

export default ChainSearchPage;
