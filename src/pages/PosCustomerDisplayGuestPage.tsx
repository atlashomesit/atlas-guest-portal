import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { getApiBaseUrl } from "@/runtime-config";
import { useTranslation } from '@/hooks/useTranslation';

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
      <main
        data-testid="pos-cfd-pair-screen"
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
          background: "#0f172a",
          color: "#f8fafc",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 380,
            background: "#1e293b",
            borderRadius: 16,
            padding: 24,
            boxShadow: "0 12px 32px rgba(0,0,0,0.35)",
          }}
        >
          <h1 style={{ margin: "0 0 8px", fontSize: 22, fontWeight: 700 }}>{t('sweep.customerDisplay')}</h1>
          <p style={{ margin: "0 0 16px", fontSize: 14, color: "#cbd5e1" }}>
            {t('sweep.enterTheCharacterPairingCodeShown')}
          </p>
          {errorMsg && (
            <div
              role="alert"
              data-testid="pos-cfd-expired-alert"
              style={{
                marginBottom: 14,
                padding: "10px 12px",
                borderRadius: 8,
                background: "#7f1d1d",
                color: "#fecaca",
                fontSize: 13,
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
                padding: "12px 14px",
                borderRadius: 10,
                border: "1px solid #475569",
                background: "#0f172a",
                color: "#f8fafc",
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
                padding: "12px 16px",
                borderRadius: 10,
                border: "none",
                background: "#2563eb",
                color: "#ffffff",
                fontSize: 15,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {t('sweep.connectDisplay')}
            </button>
          </form>
        </div>
      </main>
    );
  }

  const brandName = snapshot?.outletBrandName?.trim() || "Welcome";
  const paymentStatus = (snapshot?.paymentStatus ?? "idle").toLowerCase();
  const isSettled = paymentStatus === "settled";
  const isIdle = !loading && (!snapshot || (snapshot.idle && !isSettled));
  const items = snapshot?.items ?? [];
  const upiPayload = snapshot?.upiQrPayload?.trim() || "";

  return (
    <main
      data-testid="pos-cfd-live-screen"
      style={{
        minHeight: "100vh",
        background: "#0f172a",
        color: "#f8fafc",
        fontFamily: "system-ui, -apple-system, sans-serif",
        padding: 16,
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
            borderBottom: "1px solid #334155",
            paddingBottom: 12,
          }}
        >
          <h1 data-testid="pos-cfd-brand" style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>
            {brandName}
          </h1>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>{`Paired · ${activeCode}`}</span>
        </header>

        {errorMsg && (
          <div
            role="status"
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              background: "#78350f",
              color: "#fef3c7",
              fontSize: 13,
            }}
          >
            {errorMsg}
          </div>
        )}

        {loading ? (
          <div data-testid="pos-cfd-loading" style={{ padding: 32, textAlign: "center", color: "#94a3b8" }}>
            {t('sweep.connectingToTill')}
          </div>
        ) : isSettled ? (
          <section
            data-testid="pos-cfd-settled"
            style={{
              background: "#064e3b",
              borderRadius: 16,
              padding: 32,
              textAlign: "center",
            }}
          >
            <h2 style={{ margin: "0 0 8px", fontSize: 26, fontWeight: 700 }}>{t('sweep.paymentReceived')}</h2>
            <p style={{ margin: 0, fontSize: 16, color: "#d1fae5" }}>
              {`Thank you! Paid ${formatInr(snapshot?.netPayable)}`}
            </p>
          </section>
        ) : isIdle ? (
          <section
            data-testid="pos-cfd-idle"
            style={{
              background: "#1e293b",
              borderRadius: 16,
              padding: 36,
              textAlign: "center",
            }}
          >
            <h2 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 700 }}>{brandName}</h2>
            <p style={{ margin: 0, fontSize: 15, color: "#cbd5e1" }}>
              {t('sweep.yourBillWillAppearHereAs')}
            </p>
          </section>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: 16,
              alignItems: "start",
            }}
          >
            <section
              data-testid="pos-cfd-bill"
              style={{
                background: "#1e293b",
                borderRadius: 16,
                padding: 16,
              }}
            >
              <h2 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 600, color: "#cbd5e1" }}>{t('sweep.yourBill')}</h2>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {items.map((item, idx) => (
                  <li
                    key={`${item.name}-${idx}`}
                    data-testid={`pos-cfd-item-${idx}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 12,
                      borderBottom: "1px solid #334155",
                      paddingBottom: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>
                        {`${item.qty} × ${item.name}`}
                      </div>
                      {item.modifiers && (
                        <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>{item.modifiers}</div>
                      )}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 15, whiteSpace: "nowrap" }}>
                      {formatInr(item.lineTotal)}
                    </div>
                  </li>
                ))}
              </ul>

              <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 6, fontSize: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#cbd5e1" }}>
                  <span>{t('bookingWidget.subtotal')}</span>
                  <span>{formatInr(snapshot?.subtotal)}</span>
                </div>
                {(snapshot?.discount ?? 0) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#86efac" }}>
                    <span>{t('sweep.discount')}</span>
                    <span>{`-${formatInr(snapshot?.discount)}`}</span>
                  </div>
                )}
                {(snapshot?.gstAmount ?? 0) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#cbd5e1" }}>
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
                    paddingTop: 8,
                    borderTop: "1px solid #475569",
                  }}
                >
                  <span>{t('sweep.totalPayable')}</span>
                  <span>{formatInr(snapshot?.netPayable)}</span>
                </div>
              </div>
            </section>

            {upiPayload && (
              <section
                data-testid="pos-cfd-qr-box"
                style={{
                  background: "#ffffff",
                  color: "#0f172a",
                  borderRadius: 16,
                  padding: 20,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 12,
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: 16, fontWeight: 700 }}>{t('sweep.scanPayViaUpi')}</div>
                <div data-testid="pos-cfd-qr-svg" style={{ padding: 8, background: "#ffffff" }}>
                  <QRCodeSVG value={upiPayload} size={200} level="M" includeMargin />
                </div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{formatInr(snapshot?.netPayable)}</div>
                <div style={{ fontSize: 12, color: "#475569" }}>
                  {t('sweep.useGpayPhonepePaytmOrAny')}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
