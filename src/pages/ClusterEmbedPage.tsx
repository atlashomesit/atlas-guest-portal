import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { toISODate } from "@/utils/dateRange";

interface ClusterEmbedUnit {
  listingId: number;
  name: string;
  clusterRole: string;
  maxGuests: number;
  nightlyRateInr: number;
  totalPriceInr: number;
  nights: number;
  isAvailable: boolean;
}

interface ClusterEmbedData {
  clusterId: number;
  clusterName: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  wholeVilla: ClusterEmbedUnit | null;
  childRooms: ClusterEmbedUnit[];
}

function isoDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export default function ClusterEmbedPage() {
  const { t } = useTranslation();
  const { clusterId } = useParams<{ clusterId: string }>();
  const navigate = useNavigate();
  const [checkIn, setCheckIn] = useState(() => isoDateOffset(1));
  const [checkOut, setCheckOut] = useState(() => isoDateOffset(3));
  const [data, setData] = useState<ClusterEmbedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!clusterId || !clusterId.trim()) {
      setData(null);
      setError(t('sweep.invalidClusterEmbedLink'));
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let live = true;
    setLoading(true);
    setError(null);
    const url = buildApiUrl(
      `/api/public/embed/cluster/${encodeURIComponent(clusterId)}?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}`,
    );
    fetch(url, {
      headers: { Accept: "application/json", ...getApiHeaders() },
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ClusterEmbedData>;
      })
      .then((payload) => {
        if (live && !controller.signal.aborted) setData(payload);
      })
      .catch(() => {
        if (live && !controller.signal.aborted) {
          setError(t('sweep.unableToLoadClusterAvailabilityFor'));
        }
      })
      .finally(() => {
        if (live && !controller.signal.aborted) setLoading(false);
      });
    return () => {
      live = false;
      controller.abort();
    };
  }, [clusterId, checkIn, checkOut]);

  const handleBookUnit = (unit: ClusterEmbedUnit) => {
    navigate(
      `/reserve?listingId=${unit.listingId}&checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}`,
    );
  };

  return (
    <div
      data-testid="cluster-embed-widget"
      style={{
        maxWidth: 720,
        margin: "0 auto",
        padding: 16,
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <h2 style={{ margin: "0 0 12px", fontSize: 20 }}>
        {data?.clusterName || "Villa Availability"}
      </h2>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <label style={{ display: "flex", flexDirection: "column", fontSize: 12, gap: 4 }}>
          {t('searchPage.checkIn')}
          <input
            type="date"
            value={checkIn}
            onChange={(e) => setCheckIn(e.target.value)}
            data-testid="cluster-embed-checkin"
            style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
        </label>
        <label style={{ display: "flex", flexDirection: "column", fontSize: 12, gap: 4 }}>
          {t('searchPage.checkOut')}
          <input
            type="date"
            value={checkOut}
            onChange={(e) => setCheckOut(e.target.value)}
            data-testid="cluster-embed-checkout"
            style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1" }}
          />
        </label>
      </div>

      {loading && <p data-testid="cluster-embed-loading">{t('sweep.checkingLiveAvailability')}</p>}
      {error && <p role="alert" style={{ color: "#b91c1c" }}>{error}</p>}

      {!loading && data && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {data.wholeVilla && (
            <div
              data-testid="cluster-embed-whole-villa"
              style={{
                border: "2px solid #0f766e",
                borderRadius: 10,
                padding: 14,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{t('sweep.wholeVilla', { name: data.wholeVilla.name })}</div>
                <div style={{ fontSize: 13, color: "#475569" }}>{t('sweep.upToGuestsForNightS', { maxGuests: data.wholeVilla.maxGuests, toLocaleString: data.wholeVilla.totalPriceInr.toLocaleString("en-IN"), nights: data.wholeVilla.nights })}</div>
              </div>
              <button
                type="button"
                disabled={!data.wholeVilla.isAvailable}
                onClick={() => handleBookUnit(data.wholeVilla!)}
                data-testid={`cluster-embed-book-${data.wholeVilla.listingId}`}
                style={{
                  padding: "8px 16px",
                  borderRadius: 8,
                  border: "none",
                  background: data.wholeVilla.isAvailable ? "#0f766e" : "#cbd5e1",
                  color: "#fff",
                  fontWeight: 600,
                  cursor: data.wholeVilla.isAvailable ? "pointer" : "not-allowed",
                }}
              >
                {data.wholeVilla.isAvailable ? "Book Whole Villa" : "Unavailable"}
              </button>
            </div>
          )}

          {data.childRooms.map((room) => (
            <div
              key={room.listingId}
              data-testid={`cluster-embed-child-${room.listingId}`}
              style={{
                border: "1px solid #e2e8f0",
                borderRadius: 10,
                padding: 12,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>{room.name}</div>
                <div style={{ fontSize: 13, color: "#475569" }}>{t('sweep.upToGuestsForNightS', { maxGuests: room.maxGuests, toLocaleString: room.totalPriceInr.toLocaleString("en-IN"), nights: room.nights })}</div>
              </div>
              <button
                type="button"
                disabled={!room.isAvailable}
                onClick={() => handleBookUnit(room)}
                data-testid={`cluster-embed-book-${room.listingId}`}
                style={{
                  padding: "8px 14px",
                  borderRadius: 8,
                  border: "none",
                  background: room.isAvailable ? "#1e293b" : "#cbd5e1",
                  color: "#fff",
                  fontWeight: 600,
                  cursor: room.isAvailable ? "pointer" : "not-allowed",
                }}
              >
                {room.isAvailable ? "Book Room" : "Unavailable"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
