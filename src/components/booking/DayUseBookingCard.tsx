import { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { toISODate } from "@/utils/dateRange";
import { toSafeRedirectUrl } from "@/utils/safeUrl";

export interface PublicDayUseSlot {
  startHour: number;
  endHour: number;
  hours: number;
  availableRooms?: number;
  rateInr: number;
}

export interface PublicDayUseAvailability {
  listingId: number;
  date: string;
  dayUseEnabled: boolean;
  dayUseStartHour?: number;
  dayUseEndHour?: number;
  dayUseMinHours?: number;
  dayUseHourlyRate?: number;
  availableSlots: PublicDayUseSlot[];
}

export interface DayUseBookingCardProps {
  listingId?: number | string | null;
  listingName?: string;
  initialDate?: string;
  onNavigateToPay?: (payUrl: string) => void;
}

function todayIso(): string {
  return toISODate(new Date());
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

/**
 * HTL-103: Guest-site day-use hourly stay card.
 * Fetches GET /api/public/listings/{listingId}/day-use/availability?date=YYYY-MM-DD.
 * Renders nothing when the host has not enabled day-use for this room type.
 * Creates a PaymentPending booking via POST /api/public/bookings/day-use (10-minute unpaid hold)
 * and routes the guest straight to payment checkout before confirmation.
 */
export default function DayUseBookingCard({
  listingId,
  listingName,
  initialDate,
  onNavigateToPay,
}: DayUseBookingCardProps) {
  const numericListingId =
    typeof listingId === "number"
      ? listingId > 0 ? listingId : null
      : typeof listingId === "string" && /^\d+$/.test(listingId.trim())
        ? Number(listingId.trim())
        : null;
  const [date, setDate] = useState<string>(initialDate ?? todayIso());
  const [availability, setAvailability] = useState<PublicDayUseAvailability | null>(null);
  const [selectedStartHour, setSelectedStartHour] = useState<number | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingBooking, setPendingBooking] = useState<{
    bookingId: number;
    totalAmount: number;
    payUrl: string | null;
  } | null>(null);

  useEffect(() => {
    if (!numericListingId || numericListingId <= 0) {
      setAvailability(null);
      return;
    }
    let active = true;
    const url = buildApiUrl(
      `/api/public/listings/${encodeURIComponent(String(numericListingId))}/day-use/availability?date=${encodeURIComponent(date)}`,
    );
    fetch(url, { headers: getApiHeaders() })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicDayUseAvailability | null) => {
        if (!active) return;
        setAvailability(data);
        if (data?.dayUseEnabled && Array.isArray(data.availableSlots) && data.availableSlots.length > 0) {
          setSelectedStartHour((prev) =>
            prev != null && data.availableSlots.some((s) => s.startHour === prev)
              ? prev
              : data.availableSlots[0].startHour,
          );
        } else {
          setSelectedStartHour(null);
        }
      })
      .catch(() => {
        if (active) setAvailability(null);
      });
    return () => {
      active = false;
    };
  }, [numericListingId, date]);

  if (!numericListingId || !availability || !availability.dayUseEnabled) {
    return null;
  }

  const activeSlot = availability.availableSlots.find((s) => s.startHour === selectedStartHour) ?? null;

  async function handleReserveDayUse() {
    if (!numericListingId || !activeSlot || submitting) return;
    if (!guestName.trim() || !guestPhone.trim()) {
      setError("Please enter your name and phone number.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl("/api/public/bookings/day-use"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({
          listingId: numericListingId,
          date,
          startHour: activeSlot.startHour,
          hours: activeSlot.hours,
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          guestEmail: guestEmail.trim() || undefined,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        bookingId?: number;
        totalAmount?: number;
        payUrl?: string | null;
        payLinkToken?: string | null;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(body.message || body.error || "Selected day-use slot is no longer available.");
        return;
      }

      const resolvedPayUrl = toSafeRedirectUrl(
        body.payUrl ?? (body.payLinkToken ? `/pay/${body.payLinkToken}` : null),
      );
      setPendingBooking({
        bookingId: body.bookingId ?? 0,
        totalAmount: body.totalAmount ?? activeSlot.rateInr,
        payUrl: resolvedPayUrl,
      });
      if (resolvedPayUrl) {
        if (onNavigateToPay) {
          onNavigateToPay(resolvedPayUrl);
        } else {
          window.location.href = resolvedPayUrl;
        }
      }
    } catch {
      setError("Could not reserve this day-use slot right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      data-testid="guest-day-use-booking-card"
      aria-label="Book day-use hourly stay"
      style={{
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: 12,
        padding: 16,
        marginTop: 16,
        display: "grid",
        gap: 12,
      }}
    >
      <div>
        <h3 style={{ margin: "0 0 4px", fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
          Need a room for a few hours? Book Day-Use
        </h3>
        <p style={{ margin: 0, fontSize: 13, color: "#475569" }}>
          {listingName ? `${listingName} · ` : ""}
          ₹{(availability.dayUseHourlyRate ?? 0).toLocaleString("en-IN")}/hour · minimum {availability.dayUseMinHours ?? 3} hours.
          Payment confirms your slot; unpaid holds expire automatically after 10 minutes.
        </p>
      </div>

      <label style={{ display: "grid", gap: 4, fontSize: 13, fontWeight: 600 }}>
        Day-use date
        <input
          type="date"
          min={todayIso()}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setPendingBooking(null);
            setError(null);
          }}
          data-testid="guest-day-use-date"
          style={{ minHeight: 44, padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", width: "100%", boxSizing: "border-box" }}
        />
      </label>

      {availability.availableSlots.length === 0 ? (
        <p data-testid="guest-day-use-no-slots" style={{ margin: 0, fontSize: 13, color: "#b45309" }}>
          No day-use slots available on {date}. Try another date.
        </p>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {availability.availableSlots.map((slot) => {
            const selected = slot.startHour === selectedStartHour;
            return (
              <button
                key={slot.startHour}
                type="button"
                data-testid={`guest-day-use-slot-${slot.startHour}`}
                onClick={() => setSelectedStartHour(slot.startHour)}
                style={{
                  minHeight: 40,
                  padding: "6px 12px",
                  borderRadius: 8,
                  border: selected ? "2px solid #2563eb" : "1px solid #cbd5e1",
                  background: selected ? "#eff6ff" : "#fff",
                  color: "#0f172a",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {formatHour(slot.startHour)}–{formatHour(slot.endHour)} · ₹{slot.rateInr.toLocaleString("en-IN")}
              </button>
            );
          })}
        </div>
      )}

      {activeSlot && !pendingBooking && (
        <div style={{ display: "grid", gap: 8 }}>
          <input
            type="text"
            placeholder="Your full name"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            data-testid="guest-day-use-name"
            style={{ minHeight: 44, padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", width: "100%", boxSizing: "border-box" }}
          />
          <input
            type="tel"
            placeholder="Mobile / WhatsApp number"
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
            data-testid="guest-day-use-phone"
            style={{ minHeight: 44, padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", width: "100%", boxSizing: "border-box" }}
          />
          <input
            type="email"
            placeholder="Email (optional)"
            value={guestEmail}
            onChange={(e) => setGuestEmail(e.target.value)}
            data-testid="guest-day-use-email"
            style={{ minHeight: 44, padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", width: "100%", boxSizing: "border-box" }}
          />
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleReserveDayUse()}
            data-testid="guest-day-use-pay-btn"
            style={{
              minHeight: 44,
              padding: "10px 16px",
              borderRadius: 8,
              border: "none",
              background: "#2563eb",
              color: "#fff",
              fontWeight: 700,
              cursor: submitting ? "not-allowed" : "pointer",
            }}
          >
            {submitting
              ? "Holding slot…"
              : `Continue to pay ₹${activeSlot.rateInr.toLocaleString("en-IN")} (${formatHour(activeSlot.startHour)}–${formatHour(activeSlot.endHour)})`}
          </button>
        </div>
      )}

      {pendingBooking && (
        <div role="status" data-testid="guest-day-use-pending" style={{ fontSize: 13, color: "#1d4ed8", fontWeight: 600 }}>
          Slot held for 10 minutes (Booking #{pendingBooking.bookingId}, ₹{pendingBooking.totalAmount.toLocaleString("en-IN")}). Complete payment to confirm.
          {pendingBooking.payUrl && (
            <div style={{ marginTop: 8 }}>
              <a href={pendingBooking.payUrl} style={{ color: "#2563eb", textDecoration: "underline" }}>
                Open payment page
              </a>
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" data-testid="guest-day-use-error" style={{ margin: 0, fontSize: 13, color: "#b91c1c" }}>
          {error}
        </p>
      )}
    </section>
  );
}
