/**
 * GUEST-196: neutral screen shown when a `?tenant=<slug>` link could not be loaded in time.
 * No brand, logo, listing or photo: it must never show another host's identity.
 */
export default function TenantLookupRetryScreen({ onRetry }: { onRetry?: () => void }) {
  return (
    <div
      role="alert"
      data-testid="tenant-lookup-retry"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        fontFamily: 'system-ui, sans-serif',
        padding: '1.5rem',
        textAlign: 'center',
      }}
    >
      <p style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>We could not load this page just yet.</p>
      <p style={{ fontSize: '0.875rem', color: '#6b7280', marginTop: '0.5rem', maxWidth: '28rem' }}>
        The connection may be slow. Please try again.
      </p>
      <button
        type="button"
        data-testid="tenant-lookup-retry-button"
        onClick={onRetry ?? (() => window.location.reload())}
        style={{
          marginTop: '1rem',
          minHeight: 44,
          padding: '0 1.5rem',
          borderRadius: 8,
          border: '1px solid #374151',
          background: '#111827',
          color: '#fff',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Try again
      </button>
    </div>
  );
}
