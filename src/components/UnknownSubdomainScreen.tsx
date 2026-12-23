import { useEffect } from 'react';
import { useTranslation } from '@/hooks/useTranslation';

/**
 * Shown when no tenant owns a `<label>.atlastays.com` host. Brand-neutral: no logo, listing, photo or link,
 * so it never presents another host's identity. The tab title is replaced too, because index.html's is Atlastays'.
 */
export default function UnknownSubdomainScreen() {
  const { t } = useTranslation();
  const title = t('sweep.pageNotFound');

  useEffect(() => {
    document.title = title;
  }, [title]);

  return (
    <div
      role="alert"
      data-testid="unknown-subdomain"
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '8px',
        padding: '24px',
        textAlign: 'center',
        fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        color: '#1f2937',
        background: '#ffffff',
      }}
    >
      <h1 style={{ fontSize: '22px', fontWeight: 600, margin: 0 }}>{title}</h1>
      <p style={{ fontSize: '15px', lineHeight: 1.5, maxWidth: '460px', margin: 0, color: '#4b5563' }}>
        {t('lookupScreen.notFoundBody')}
      </p>
    </div>
  );
}
