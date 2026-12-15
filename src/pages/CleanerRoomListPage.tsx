import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from "@/utils/serverReason";

interface CleanerRoomItem {
  listingId: number;
  roomName: string;
  status: string;
}

/**
 * BNB-102: Scoped single-day tokenized cleaner page (zero guest phone, zero money totals)
 * with 1-tap "Mark Clean" calling POST /api/public/cleaner/{token}/rooms/{listingId}/clean.
 */
export default function CleanerRoomListPage() {
  const { t } = useTranslation();
  const { token = "" } = useParams<{ token: string }>();
  const [date, setDate] = useState<string>("");
  const [rooms, setRooms] = useState<CleanerRoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    if (!token) {
      setRooms([]);
      setDate("");
      setActionError(null);
      setError(t('sweep.invalidCleaningLink'));
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActionError(null);
    setRooms([]);
    setDate("");
    fetch(buildApiUrl(`/api/public/cleaner/${encodeURIComponent(token)}`), {
      headers: getApiHeaders(),
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(res.status === 404 ? "This cleaning link has expired or is invalid." : t('sweep.couldNotLoadTodaySCleaning'));
        }
        return res.json() as Promise<{ date?: string; rooms?: CleanerRoomItem[] }>;
      })
      .then((data) => {
        if (cancelled) return;
        setDate(data.date ?? "");
        setRooms(Array.isArray(data.rooms) ? data.rooms : []);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(guestErrorText(err, t('sweep.couldNotLoadTodaySCleaning')));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleMarkClean = async (listingId: number) => {
    setBusyId(listingId);
    setActionError(null);
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/cleaner/${encodeURIComponent(token)}/rooms/${listingId}/clean`),
        {
          method: "POST",
          headers: getApiHeaders(),
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setRooms((prev) => prev.map((r) => (r.listingId === listingId ? { ...r, status: "Clean" } : r)));
    } catch {
      setActionError(t('sweep.couldNotUpdateRoomStatusPlease'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="mx-auto max-w-md px-4 py-6" data-testid="cleaner-room-list-page">
      <header className="mb-4">
        <h1 className="text-xl font-bold text-text-primary">{t('sweep.todaySCleaningList')}</h1>
        {date ? <p className="text-xs text-text-muted mt-0.5">{date}</p> : null}
      </header>

      {loading ? (
        <p className="text-sm text-text-muted">{t('sweep.loadingRooms')}</p>
      ) : error ? (
        <div
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          data-testid="cleaner-error"
          role="alert"
        >
          {error}
        </div>
      ) : rooms.length === 0 ? (
        <p className="text-sm text-text-muted">{t('sweep.noRoomsAssignedForToday')}</p>
      ) : (
        <>
          {actionError && (
            <div
              className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              data-testid="cleaner-error"
              role="alert"
            >
              {actionError}
            </div>
          )}
          <ul className="space-y-3" data-testid="cleaner-rooms-list">
          {rooms.map((room) => {
            const isClean = room.status.toLowerCase() === "clean";
            return (
              <li
                key={room.listingId}
                data-testid={`cleaner-room-${room.listingId}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-surface p-4"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-text-primary truncate">{room.roomName}</p>
                  <span
                    data-testid={`cleaner-room-status-${room.listingId}`}
                    className={`inline-block mt-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      isClean ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {room.status}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isClean || busyId === room.listingId}
                  onClick={() => void handleMarkClean(room.listingId)}
                  data-testid={`cleaner-mark-clean-${room.listingId}`}
                  className="shrink-0 rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {isClean ? "Clean ✓" : busyId === room.listingId ? "Saving…" : "Mark Clean"}
                </button>
              </li>
            );
          })}
          </ul>
        </>
      )}
    </main>
  );
}
