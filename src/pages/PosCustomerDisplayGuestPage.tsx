import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { getApiBaseUrl } from "@/runtime-config";
import { useTranslation } from '@/hooks/useTranslation';
import { useIsPhone } from '@/hooks/useIsPhone';
import { useBottomObstruction } from '@/hooks/useBottomObstruction';

export interface PosCustomerDisplayLineItem {
  name: string;
  qty: number;
  modifiers?: string | null;
  lineTotal: number;
}

export interface PosCustomerDisplayViewResponse {
  idle: boolean;
  outletId?: number;
  outletBrandName?: string | null;
  items: PosCustomerDisplayLineItem[];
  subtotal?: number;
  discount?: number;
  gstAmount?: number;
  netPayable: number;
  upiQrPayload?: string | null;
  paymentStatus?: string | null;
  updatedAtUtc?: string | null;
}

const POLL_INTERVAL_MS = 2000;

function formatInr(amount: number | undefined | null): string {
  const value = typeof amount === "number" && Number.isFinite(amount) ? amount : 0;
  return `₹${value.toFixed(2)}`;
}

export default function PosCustomerDisplayGuestPage(): React.ReactElement {
  const { t } = useTranslation();
  const { pairCode: routePairCode } = useParams<{ pairCode?: string }>();
  const navigate = useNavigate();
  const activeCode = (routePairCode ?? "").trim().toUpperCase();

  const [codeInput, setCodeInput] = useState(activeCode);
  const [snapshot, setSnapshot] = useState<PosCustomerDisplayViewResponse | null>(null);
  const [expired, setExpired] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(activeCode));

  const fetchSnapshot = useCallback(async (code: string, signal?: AbortSignal) => {
    try {
      const base = getApiBaseUrl();
      const res = await fetch(`${base}/api/pos/customer-display/view/${encodeURIComponent(code)}`, {
        signal,
      });
      if (res.status === 401) {
        setExpired(true);
        setErrorMsg("Display pairing code is invalid or expired. Ask staff for a new code.");
        setLoading(false);
        return false;
      }
      if (!res.ok) {
        setErrorMsg("Unable to reach the till right now. Retrying…");
        setLoading(false);
        return true;
      }
      const data = (await res.json()) as PosCustomerDisplayViewResponse;
      setSnapshot(data);
      setExpired(false);
      setErrorMsg(null);
      setLoading(false);
      return true;
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return false;
      setErrorMsg("Connection interrupted. Retrying…");
      setLoading(false);
      return true;
    }
  }, []);

  const covered = useBottomObstruction(useIsPhone());

  useEffect(() => {
    setCodeInput(activeCode);
    setExpired(false);
    setErrorMsg(null);
    if (!activeCode) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    let timerId: number | undefined;
    let active = true;

    const poll = async () => {
      const keepPolling = await fetchSnapshot(activeCode, controller.signal);
      if (active && keepPolling) {
        timerId = window.setTimeout(poll, POLL_INTERVAL_MS);
      }
    };
    void poll();

    return () => {
      active = false;
      controller.abort();
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, [activeCode, fetchSnapshot]);

  const handlePairSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeInput.trim().toUpperCase();
    if (!cleaned) return;
    navigate(`/pos/display/${encodeURIComponent(cleaned)}`);
  };

  if (!activeCode || expired) {
    return (
      <section
        data-testid="pos-cfd-pair-screen"
        style={{
          minHeight: "min(520px, calc(100dvh - 180px))",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "28px 16px 48px",
          background: "var(--gradient-section, linear-gradient(180deg, #fefcf9 0%, #fde0c8 100%))",
          color: "var(--text-primary, #3b1f1e)",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 400,
            background: "var(--bg-surface, #ffffff)",
            border: "1px solid var(--border-subtle, rgba(59, 31, 30, 0.12))",
            borderRadius: 20,
            padding: 24,
            boxShadow: "var(--shadow-level-2, 0 4px 28px rgba(59, 31, 30, 0.08))",
          }}
        >
          <h1 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 700, color: "var(--text-primary, #3b1f1e)" }}>{t('sweep.customerDisplay')}</h1>
          <p style={{ margin: "0 0 18px", fontSize: 14, lineHeight: 1.5, color: "var(--text-muted, #6b4a48)" }}>
            {t('sweep.enterTheCharacterPairingCodeShown')}
          </p>
          {errorMsg && (
            <div
              role="alert"
              data-testid="pos-cfd-expired-alert"
              style={{
                marginBottom: 14,
                padding: "10px 12px",
                borderRadius: 10,
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#991b1b",
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              {errorMsg}
            </div>
          )}
          <form onSubmit={handlePairSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <input
              type="text"
              aria-label={t('sweep.pairingCode')}
              data-testid="pos-cfd-code-input"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder={t('sweep.egPairingCode')}
              maxLength={12}
              style={{
                width: "100%",
                boxSizing: "border-box",
                minHeight: 48,
                padding: "12px 14px",
                borderRadius: 12,
                border: "1.5px solid var(--border-input, var(--border-strong, rgba(59, 31, 30, 0.22)))",
                background: "var(--bg-primary, #fefcf9)",
                color: "var(--text-primary, #3b1f1e)",
                fontSize: 18,
                letterSpacing: 3,
                textAlign: "center",
                fontWeight: 700,
              }}
            />
            <button
              type="submit"
              data-testid="pos-cfd-pair-submit"
              style={{
                width: "100%",
                minHeight: 48,
                padding: "12px 18px",
                borderRadius: "var(--radius-pill, 9999px)",
                border: "none",
                background: "var(--cta-primary, #c04528)",
                color: "var(--text-on-cta, #ffffff)",
                fontSize: 15,
                fontWeight: 600,
                cursor: "pointer",
                boxShadow: "var(--shadow-cta, 0 6px 22px rgba(212, 114, 78, 0.35))",
              }}
            >
              {t('sweep.connectDisplay')}
            </button>
          </form>
        </div>
      </section>
    );
  }

  const brandName = snapshot?.outletBrandName?.trim() || "Welcome";
  const paymentStatus = (snapshot?.paymentStatus ?? "idle").toLowerCase();
  const isSettled = paymentStatus === "settled";
  const isIdle = !loading && (!snapshot || (snapshot.idle && !isSettled));
  const items = snapshot?.items ?? [];
  const upiPayload = snapshot?.upiQrPayload?.trim() || "";

  return (
    <section
      data-testid="pos-cfd-live-screen"
      style={{
        minHeight: "min(560px, calc(100dvh - 160px))",
        background: "var(--gradient-section, linear-gradient(180deg, #fefcf9 0%, #fde0c8 100%))",
        color: "var(--text-primary, #3b1f1e)",
        padding: "24px 16px 48px",
        // Phones: room to scroll the QR clear of the cookie banner and chat button.
        ...(covered ? { paddingBottom: covered + 16 } : null),
        boxSizing: "border-box",
      }}
    >
      <div style={{ maxWidth: 880, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            borderBottom: "1px solid var(--border-strong, rgba(59, 31, 30, 0.16))",
            paddingBottom: 12,
          }}
        >
          <h1 data-testid="pos-cfd-brand" style={{ margin: 0, fontSize: 22, fontWeight: 700, color: "var(--text-primary, #3b1f1e)" }}>
            {brandName}
          </h1>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted, #6b4a48)" }}>{`Paired · ${activeCode}`}</span>
        </header>

        {errorMsg && (
          <div
            role="status"
            style={{
              padding: "10px 12px",
              borderRadius: 10,
              background: "#fffbeb",
              border: "1px solid #fcd34d",
              color: "#92400e",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div data-testid="pos-cfd-loading" style={{ padding: 32, textAlign: "center", color: "var(--text-muted, #6b4a48)" }}>
            {t('sweep.connectingToTill')}
          </div>
        ) : isSettled ? (
          <section
            data-testid="pos-cfd-settled"
            style={{
              background: "#ecfdf5",
              border: "1px solid #6ee7b7",
              color: "#065f46",
              borderRadius: 20,
              padding: 28,
              textAlign: "center",
              boxShadow: "var(--shadow-level-1, 0 2px 12px rgba(59, 31, 30, 0.06))",
            }}
          >
            <h2 style={{ margin: "0 0 8px", fontSize: 26, fontWeight: 700, color: "#065f46" }}>{t('sweep.paymentReceived')}</h2>
            <p style={{ margin: 0, fontSize: 16, color: "#047857", fontWeight: 500 }}>
              {`Thank you! Paid ${formatInr(snapshot?.netPayable)}`}
            </p>
          </section>
        ) : isIdle ? (
          <section
            data-testid="pos-cfd-idle"
            style={{
              background: "var(--bg-surface, #ffffff)",
              border: "1px solid var(--border-subtle, rgba(59, 31, 30, 0.12))",
              borderRadius: 20,
              padding: 32,
              textAlign: "center",
              boxShadow: "var(--shadow-level-1, 0 2px 12px rgba(59, 31, 30, 0.06))",
            }}
          >
            <h2 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 700, color: "var(--text-primary, #3b1f1e)" }}>{brandName}</h2>
            <p style={{ margin: 0, fontSize: 15, color: "var(--text-muted, #6b4a48)" }}>
              {t('sweep.yourBillWillAppearHereAs')}
            </p>
          </section>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))",
              gap: 16,
              alignItems: "start",
            }}
          >
            <section
              data-testid="pos-cfd-bill"
              style={{
                background: "var(--bg-surface, #ffffff)",
                border: "1px solid var(--border-subtle, rgba(59, 31, 30, 0.12))",
                borderRadius: 20,
                padding: 18,
                boxShadow: "var(--shadow-level-1, 0 2px 12px rgba(59, 31, 30, 0.06))",
              }}
            >
              <h2 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 600, color: "var(--text-muted, #6b4a48)" }}>{t('sweep.yourBill')}</h2>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {items.map((item, idx) => (
                  <li
                    key={`${item.name}-${idx}`}
                    data-testid={`pos-cfd-item-${idx}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      borderBottom: "1px solid var(--border-subtle, rgba(59, 31, 30, 0.10))",
                      paddingBottom: 8,
                    }}
                  >
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                      <div style={{ fontWeight: 600, fontSize: 15, color: "var(--text-primary, #3b1f1e)" }}>
                        {`${item.qty} × ${item.name}`}
                      </div>
                      {item.modifiers && (
                        <div style={{ fontSize: 12, color: "var(--text-muted, #6b4a48)", marginTop: 2 }}>{item.modifiers}</div>
                      )}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 15, whiteSpace: "nowrap", color: "var(--text-primary, #3b1f1e)" }}>
                      {formatInr(item.lineTotal)}
                    </div>
                  </li>
                ))}
              </ul>

              <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 6, fontSize: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-muted, #6b4a48)" }}>
                  <span>{t('bookingWidget.subtotal')}</span>
                  <span>{formatInr(snapshot?.subtotal)}</span>
                </div>
                {(snapshot?.discount ?? 0) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#065f46", fontWeight: 500 }}>
                    <span>{t('sweep.discount')}</span>
                    <span>{`-${formatInr(snapshot?.discount)}`}</span>
                  </div>
                )}
                {(snapshot?.gstAmount ?? 0) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-muted, #6b4a48)" }}>
                    <span>GST</span>
                    <span>{formatInr(snapshot?.gstAmount)}</span>
                  </div>
                )}
                <div
                  data-testid="pos-cfd-net-payable"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 20,
                    fontWeight: 700,
                    paddingTop: 10,
                    borderTop: "1px solid var(--border-strong, rgba(59, 31, 30, 0.20))",
                    color: "var(--text-primary, #3b1f1e)",
                  }}
                >
                  <span>{t('sweep.totalPayable')}</span>
                  <span style={{ color: "var(--brand-primary-dark, #9e351d)" }}>{formatInr(snapshot?.netPayable)}</span>
                </div>
              </div>
            </section>

            {upiPayload && (
              <section
                data-testid="pos-cfd-qr-box"
                style={{
                  background: "#ffffff",
                  color: "var(--text-primary, #3b1f1e)",
                  border: "1px solid var(--border-subtle, rgba(59, 31, 30, 0.12))",
                  borderRadius: 20,
                  padding: 20,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 12,
                  textAlign: "center",
                  boxShadow: "var(--shadow-level-1, 0 2px 12px rgba(59, 31, 30, 0.06))",
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 700 }}>{t('sweep.scanPayViaUpi')}</div>
                <div data-testid="pos-cfd-qr-svg" style={{ padding: 8, background: "#ffffff" }}>
                  <QRCodeSVG value={upiPayload} size={200} level="M" includeMargin />
                </div>
                <div style={{ fontSize: 18, fontWeight: 700, color: "var(--brand-primary-dark, #9e351d)" }}>{formatInr(snapshot?.netPayable)}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted, #6b4a48)" }}>
                  {t('sweep.useGpayPhonepePaytmOrAny')}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
