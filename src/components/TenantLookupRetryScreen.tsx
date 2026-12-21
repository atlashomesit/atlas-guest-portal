/**
 * GUEST-196: neutral screen shown when a `?tenant=<slug>` link could not be loaded in time.
 * No brand, logo, listing or photo: it must never show another host's identity.
 */
export default function TenantLookupRetryScreen({ onRetry, notFound = false }: { onRetry?: () => void; notFound?: boolean }) {
  if (notFound) {
    // A slug that does not exist: retrying cannot help, so say so plainly and offer the way out (the site's home page, without ?tenant=).
    const home = typeof window !== 'undefined' ? window.location.origin + '/' : '/';
    return (
      <div
        role="alert"
        data-testid="tenant-lookup-not-found"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', fontFamily: 'system-ui, sans-serif', padding: '1.5rem', textAlign: 'center' }}
      >
        <p style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>Page not found</p>
        <p style={{ fontSize: '0.875rem', color: '#6b7280', marginTop: '0.5rem', maxWidth: '28rem' }}>
          We could not find the page you were looking for. The link may be old or mistyped.
        </p>
        <a
          href={home}
          data-testid="tenant-lookup-home-link"
          style={{ marginTop: '1rem', minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 1.5rem', borderRadius: 8, border: '1px solid #374151', background: '#111827', color: '#fff', fontWeight: 600, textDecoration: 'none' }}
        >
          Go to the home page
        </a>
      </div>
    );
  }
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
