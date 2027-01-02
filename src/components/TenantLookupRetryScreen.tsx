import { useRef, useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';

/**
 * GUEST-196: neutral screen shown when a `?tenant=<slug>` link could not be loaded in time.
 * No brand, logo, listing or photo: it must never show another host's identity.
 */
export default function TenantLookupRetryScreen({ onRetry, notFound = false }: { onRetry?: () => void; notFound?: boolean }) {
  const { t } = useTranslation();
  const [retrying, setRetrying] = useState(false);
  const retryingRef = useRef(false);

  const handleRetryClick = () => {
    if (retryingRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    if (onRetry) {
      onRetry();
    } else {
      window.location.reload();
    }
  };
  if (notFound) {
    // A slug that does not exist: retrying cannot help, so say so plainly and offer the way out (the site's home page, without ?tenant=).
    const home = typeof window !== 'undefined' ? window.location.origin + '/' : '/';
    return (
      <div
        role="alert"
        data-testid="tenant-lookup-not-found"
        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', fontFamily: 'system-ui, sans-serif', padding: '1.5rem', textAlign: 'center' }}
      >
        <p style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>{t('sweep.pageNotFound')}</p>
        <p style={{ fontSize: '0.875rem', color: '#6b7280', marginTop: '0.5rem', maxWidth: '28rem' }}>
          {t('lookupScreen.notFoundBody')}
        </p>
        <a
          href={home}
          data-testid="tenant-lookup-home-link"
          style={{ marginTop: '1rem', minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 1.5rem', borderRadius: 8, border: '1px solid #374151', background: '#111827', color: '#fff', fontWeight: 600, textDecoration: 'none' }}
        >
          {t('lookupScreen.goHome')}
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
      <p style={{ fontSize: '1.125rem', fontWeight: 600, margin: 0 }}>{t('lookupScreen.loadFailed')}</p>
      <p style={{ fontSize: '0.875rem', color: '#6b7280', marginTop: '0.5rem', maxWidth: '28rem' }}>
        {t('lookupScreen.slowConnection')}
      </p>
      <button
        type="button"
        data-testid="tenant-lookup-retry-button"
        disabled={retrying}
        onClick={handleRetryClick}
        style={{
          marginTop: '1rem',
          minHeight: 44,
          padding: '0 1.5rem',
          borderRadius: 8,
          border: '1px solid #374151',
          background: '#111827',
          color: '#fff',
          fontWeight: 600,
          cursor: retrying ? 'default' : 'pointer',
          opacity: retrying ? 0.65 : 1,
        }}
      >
        {t('yourBooking.tryAgain')}
      </button>
    </div>
  );
}
