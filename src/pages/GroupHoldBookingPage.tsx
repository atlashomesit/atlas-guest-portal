import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { formatCurrency } from '@/utils/formatting';
import { useTranslation } from '@/hooks/useTranslation';
import { serverReason } from '@/utils/serverReason';

export interface GroupHoldRoomDto {
  memberId: number;
  listingId: number;
  listingName: string;
  maxGuests: number;
  amountInr: number;
  currency: string;
}

export interface PublicGroupLinkDto {
  groupId: number;
  groupName: string;
  groupCode?: string | null;
  shareToken?: string | null;
  propertyName?: string | null;
  hostWhatsappPhone?: string | null;
  checkIn: string;
  checkOut: string;
  nights: number;
  expiresAtUtc?: string | null;
  discountPercent?: number | null;
  ended: boolean;
  allBooked: boolean;
  roomsLeft: number;
  rooms: GroupHoldRoomDto[];
}

export interface ClaimGroupRoomResponse {
  bookingId: number;
  orderId: string;
  amountInr: number;
  amountPaise: number;
  currency: string;
  claimedUntilUtc: string;
}

const GroupHoldBookingPage: React.FC = () => {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();

  const [group, setGroup] = useState<PublicGroupLinkDto | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(token));
  const [notFound, setNotFound] = useState<boolean>(false);
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);

  const [codeInput, setCodeInput] = useState<string>('');
  const [activeGroupCode, setActiveGroupCode] = useState<string | null>(null);
  const [codeLookupError, setCodeLookupError] = useState<string | null>(null);
  const [lookingUpCode, setLookingUpCode] = useState<boolean>(false);

  const [guestName, setGuestName] = useState<string>('');
  const [guestPhone, setGuestPhone] = useState<string>('');
  const [guestEmail, setGuestEmail] = useState<string>('');
  const [claiming, setClaiming] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const applyLoadedGroup = useCallback((data: PublicGroupLinkDto) => {
    setGroup(data);
    setNotFound(false);
    if (data.rooms && data.rooms.length > 0) {
      setSelectedMemberId((prev) =>
        prev && data.rooms.some((r) => r.memberId === prev)
          ? prev
          : data.rooms[0].memberId,
      );
    } else {
      setSelectedMemberId(null);
    }
  }, []);

  const loadGroupByCode = useCallback(
    async (rawCode: string) => {
      const normalized = rawCode.trim().toUpperCase();
      if (!normalized) {
        setCodeLookupError(t('r5.groupHold.enterCode'));
        return;
      }
      setLookingUpCode(true);
      setCodeLookupError(null);
      setErrorMessage(null);
      try {
        const res = await fetch(
          buildApiUrl(`/api/public/group-links/by-code/${encodeURIComponent(normalized)}`),
          {
            headers: {
              ...getApiHeaders(getTenantContext()?.slug),
              Accept: 'application/json',
            },
          },
        );
        if (!res.ok) {
          const reason = serverReason(await res.json().catch(() => null));
          setGroup(null);
          setActiveGroupCode(null);
          setCodeLookupError(reason ?? t('r5.groupHold.noActiveBlock'));
          return;
        }
        const data = (await res.json()) as PublicGroupLinkDto;
        setActiveGroupCode(normalized);
        applyLoadedGroup(data);
      } catch {
        setGroup(null);
        setActiveGroupCode(null);
        setCodeLookupError(t('r5.groupHold.lookupFailed'));
      } finally {
        setLookingUpCode(false);
      }
    },
    [applyLoadedGroup],
  );

  const loadGroupLink = useCallback(async () => {
    if (!token) {
      if (activeGroupCode) {
        await loadGroupByCode(activeGroupCode);
      } else {
        setLoading(false);
      }
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/group-links/${encodeURIComponent(token)}`),
        {
          headers: {
            ...getApiHeaders(getTenantContext()?.slug),
            Accept: 'application/json',
          },
        },
      );
      if (!res.ok) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      const data = (await res.json()) as PublicGroupLinkDto;
      applyLoadedGroup(data);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [token, activeGroupCode, loadGroupByCode, applyLoadedGroup]);

  useEffect(() => {
    if (token) {
      void loadGroupLink();
    } else {
      setLoading(false);
    }
  }, [token, loadGroupLink]);

  const selectedRoom =
    group?.rooms.find((r) => r.memberId === selectedMemberId) ??
    group?.rooms[0] ??
    null;

  const handleClaimAndPay = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if ((!token && !activeGroupCode) || !selectedRoom) {
      setErrorMessage(t('r5.groupHold.pickRoom'));
      return;
    }
    if (!guestName.trim()) {
      setErrorMessage(t('r5.groupHold.enterFullName'));
      return;
    }
    const phoneDigits = guestPhone.replace(/\D/g, '');
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      setErrorMessage(t('r5.groupHold.invalidPhone'));
      return;
    }

    setClaiming(true);
    try {
      const claimPath = token
        ? `/api/public/group-links/${encodeURIComponent(token)}/rooms/${selectedRoom.memberId}/claim`
        : `/api/public/group-links/by-code/${encodeURIComponent(activeGroupCode!)}/rooms/${selectedRoom.memberId}/claim`;
      const res = await fetch(buildApiUrl(claimPath), {
        method: 'POST',
        headers: {
          ...getApiHeaders(getTenantContext()?.slug),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestEmail: guestEmail.trim() || undefined,
        }),
      });

      if (res.status === 409) {
        let code = '';
        try {
          const body = (await res.json()) as { code?: string; error?: string };
          code = body?.code ?? '';
        } catch {
          // ignore
        }
        if (code === 'GROUP_LINK_ENDED') {
          setGroup((prev) => (prev ? { ...prev, ended: true, rooms: [], roomsLeft: 0 } : prev));
          setErrorMessage(t('r5.groupHold.linkEnded'));
        } else {
          setErrorMessage(t('r5.groupHold.roomTaken'));
          await loadGroupLink();
        }
        setClaiming(false);
        return;
      }

      if (!res.ok) {
        // BNB-048: a refusal carries its own sentence (a 403 says "contact the property"); asking the guest to try again would be wrong.
        // "Please try again" is true for a server fault or a rate limit (the translated line stays), false for a refusal (its reason replaces it).
        const refusal = res.status < 500 && res.status !== 429 ? serverReason(await res.json().catch(() => null)) : null;
        setErrorMessage(refusal ?? t('r5.groupHold.claimFailed'));
        setClaiming(false);
        return;
      }

      const claimed = (await res.json()) as ClaimGroupRoomResponse;
      navigate(`/booking/${claimed.bookingId}`, {
        state: {
          orderId: claimed.orderId,
          amountInr: claimed.amountInr,
          fromGroupHold: true,
        },
      });
    } catch {
      setErrorMessage(t('r5.groupHold.claimFailed'));
    } finally {
      setClaiming(false);
    }
  };

  if (loading) {
    return (
      <div
        data-testid="group-hold-loading"
        className="mx-auto max-w-xl px-4 py-6 sm:py-10"
      >
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
          <h1 className="text-2xl font-bold text-text-primary mb-2">
            {t('groupHold.bookFromGroupBlock')}
          </h1>
          <p role="status" className="text-sm text-text-secondary">{t('groupHold.loadingRooms')}</p>
        </div>
      </div>
    );
  }

  if (!token && !group) {
    return (
      <div
        data-testid="group-code-lookup-page"
        className="mx-auto max-w-xl px-4 py-6 sm:py-10"
      >
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
          <h1 className="text-2xl font-bold text-text-primary mb-2">
            {t('groupHold.bookFromGroupBlock')}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary leading-relaxed mb-5">
            {t('groupHold.enterGroupCodeHint')}
          </p>
          <form
            data-testid="group-code-lookup-form"
            onSubmit={(e) => {
              e.preventDefault();
              void loadGroupByCode(codeInput);
            }}
            className="flex flex-col gap-3"
          >
            <label htmlFor="group-code-input" className="text-sm font-semibold text-text-primary">
              {t('groupHold.groupCodeLabel')}
            </label>
            <input
              id="group-code-input"
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder={t('sweep.egWeddingCode')}
              data-testid="group-code-input"
              className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2.5 text-base uppercase text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
            />
            {codeLookupError && (
              <div
                role="alert"
                data-testid="group-code-error"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800"
              >
                {codeLookupError}
              </div>
            )}
            <button
              type="submit"
              disabled={lookingUpCode}
              data-testid="group-code-lookup-btn"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {lookingUpCode ? t('groupHold.findingRooms') : t('groupHold.viewGroupRooms')}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (notFound || !group) {
    return (
      <div
        data-testid="group-hold-ended"
        className="mx-auto max-w-xl px-4 py-6 sm:py-10"
      >
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 text-center">
          <h1 className="text-2xl font-bold text-text-primary mb-2">
            {t('groupHold.linkEndedTitle')}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary mb-5">
            {t('groupHold.contactHostForRoom')}
          </p>
          <Link
            to="/"
            className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition hover:opacity-90"
          >
            {t('favorites.backToHome')}
          </Link>
        </div>
      </div>
    );
  }

  const hostDigits = (group.hostWhatsappPhone ?? '').replace(/\D/g, '');
  const hostWaHref = hostDigits
    ? `https://wa.me/${hostDigits}?text=${encodeURIComponent(`Hi, I am checking on the group booking for ${group.groupName}.`)}`
    : null;

  if (group.ended) {
    return (
      <div
        data-testid="group-hold-ended"
        className="mx-auto max-w-xl px-4 py-6 sm:py-10"
      >
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 text-center">
          <h1 className="text-2xl font-bold text-text-primary mb-2">
            {t('groupHold.linkEndedTitle')}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary mb-5">
            {t('groupHold.holdNoLongerActive', { groupName: group.groupName })}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {hostWaHref && (
              <a
                href={hostWaHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="group-hold-whatsapp-host"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[#15803d] px-5 py-2.5 text-sm font-semibold text-white no-underline"
              >
                {t('groupHold.messageHostWhatsapp')}
              </a>
            )}
            <Link
              to="/"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-5 py-2.5 text-sm font-semibold text-text-primary hover:bg-bg-muted"
            >
              {t('favorites.backToHome')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (group.allBooked || group.rooms.length === 0) {
    return (
      <div
        data-testid="group-hold-all-booked"
        className="mx-auto max-w-xl px-4 py-6 sm:py-10"
      >
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 text-center">
          <h1 className="text-2xl font-bold text-text-primary mb-2">
            {t('groupHold.allRoomsBookedTitle')}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary mb-5">
            {t('groupHold.everyRoomClaimed', { groupName: group.groupName })}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {hostWaHref && (
              <a
                href={hostWaHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="group-hold-whatsapp-host"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[#15803d] px-5 py-2.5 text-sm font-semibold text-white no-underline"
              >
                {t('groupHold.messageHostWhatsapp')}
              </a>
            )}
            <Link
              to="/"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-5 py-2.5 text-sm font-semibold text-text-primary hover:bg-bg-muted"
            >
              {t('favorites.backToHome')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="group-hold-page"
      style={{
        maxWidth: 1120,
        margin: '0 auto',
        padding: '24px 16px 48px',
        boxSizing: 'border-box',
      }}
    >
      <header style={{ marginBottom: 24 }}>
        {group.propertyName && (
          <p
            style={{
              margin: '0 0 4px 0',
              fontSize: 13,
              fontWeight: 600,
              color: '#b8472f',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {group.propertyName}
          </p>
        )}
        <h1 style={{ margin: '0 0 8px 0', fontSize: 26, fontWeight: 700, color: '#1e293b' }}>
          {group.groupName}
        </h1>
        <p style={{ margin: 0, fontSize: 14, color: '#475569' }}>
          {group.checkIn} to {group.checkOut} · {group.nights}{' '}
          {group.nights === 1 ? 'night' : 'nights'} · {group.roomsLeft}{' '}
          {group.roomsLeft === 1 ? 'room left' : 'rooms left'}
          {group.discountPercent ? ` · ${group.discountPercent}% group discount applied` : ''}
        </p>
      </header>

      {errorMessage && (
        <div
          role="alert"
          data-testid="group-hold-error"
          style={{
            marginBottom: 16,
            padding: '12px 14px',
            borderRadius: 10,
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          {errorMessage}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
          gap: 24,
          alignItems: 'start',
        }}
      >
        {/* Left column: Held rooms grid */}
        <section aria-label={t('r5.groupHold.heldRooms')}>
          <h2 style={{ margin: '0 0 12px 0', fontSize: 18, fontWeight: 700, color: '#1e293b' }}>
            {t('groupHold.pickYourRoom')}
          </h2>
          <div
            data-testid="group-hold-rooms-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))',
              gap: 12,
            }}
          >
            {group.rooms.map((room) => {
              const isSelected = selectedRoom?.memberId === room.memberId;
              return (
                <button
                  key={room.memberId}
                  type="button"
                  data-testid={`group-room-card-${room.memberId}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedMemberId(room.memberId)}
                  style={{
                    textAlign: 'left',
                    padding: 16,
                    borderRadius: 14,
                    border: isSelected ? '2px solid #b8472f' : '1px solid #cbd5e1',
                    backgroundColor: isSelected ? '#fffaf5' : '#ffffff',
                    cursor: 'pointer',
                    boxSizing: 'border-box',
                    width: '100%',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <strong style={{ fontSize: 16, color: '#1e293b' }}>{room.listingName}</strong>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                        color: isSelected ? '#b8472f' : '#64748b',
                      }}
                    >
                      {isSelected ? t('groupHold.selected') : t('groupHold.select')}
                    </span>
                  </div>
                  <p style={{ margin: '0 0 8px 0', fontSize: 13, color: '#64748b' }}>
                    {room.maxGuests === 1
                      ? t('groupHold.upToGuest', { count: room.maxGuests })
                      : t('groupHold.upToGuests', { count: room.maxGuests })}
                  </p>
                  <p
                    data-testid={`group-room-price-${room.memberId}`}
                    style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f172a' }}
                  >
                    {formatCurrency(room.amountInr)}
                    <span style={{ fontSize: 12, fontWeight: 400, color: '#64748b' }}>
                      {' '}
                      {group.nights === 1
                        ? t('groupHold.totalForNight', { count: group.nights })
                        : t('groupHold.totalForNights', { count: group.nights })}
                    </span>
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right column: Guest details + Summary box */}
        <aside
          data-testid="group-hold-summary-box"
          style={{
            padding: 20,
            borderRadius: 16,
            border: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            boxSizing: 'border-box',
            width: '100%',
          }}
        >
          <h2 style={{ margin: '0 0 12px 0', fontSize: 18, fontWeight: 700, color: '#1e293b' }}>
            {t('groupHold.claimAndPayHeading')}
          </h2>
          {selectedRoom && (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                backgroundColor: '#f8fafc',
                marginBottom: 16,
                fontSize: 14,
              }}
            >
              <div style={{ fontWeight: 700, color: '#0f172a' }}>{selectedRoom.listingName}</div>
              <div style={{ color: '#475569', marginTop: 2 }}>
                {group.checkIn} → {group.checkOut} ({group.nights}{' '}
                {group.nights === 1 ? t('bookingWidget.night') : t('bookingWidget.nights')})
              </div>
              <div
                data-testid="group-selected-room-total"
                style={{ fontWeight: 700, color: '#b8472f', marginTop: 6, fontSize: 16 }}
              >
                {t('groupHold.groupPrice', { price: formatCurrency(selectedRoom.amountInr) })}
              </div>
            </div>
          )}

          <form onSubmit={handleClaimAndPay} noValidate data-testid="group-claim-form">
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm font-semibold text-text-primary">
                <span>{t('groupHold.yourFullName')}</span>
                <input
                  type="text"
                  data-testid="group-claim-name"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder={t('groupHold.enterGuestNamePlaceholder')}
                  className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-sm font-semibold text-text-primary">
                <span>{t('groupHold.whatsappOrMobile')}</span>
                <input
                  type="tel"
                  data-testid="group-claim-phone"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder={t('quickPay.mobilePlaceholder')}
                  className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-sm font-semibold text-text-primary">
                <span>{t('groupHold.emailOptional')}</span>
                <input
                  type="email"
                  data-testid="group-claim-email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder={t('yourBooking.directPassEmailPlaceholder')}
                  className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
                />
              </label>

              <button
                type="submit"
                disabled={claiming || !selectedRoom}
                data-testid="group-claim-submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-4 py-3 text-sm font-bold text-[var(--text-on-cta)] shadow-level1 transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {claiming
                  ? t('groupHold.holdingYourRoom')
                  : selectedRoom
                    ? t('groupHold.payAmountViaUpiRazorpay', { amount: formatCurrency(selectedRoom.amountInr) })
                    : t('groupHold.payViaUpiRazorpay')}
              </button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
};

export default GroupHoldBookingPage;
