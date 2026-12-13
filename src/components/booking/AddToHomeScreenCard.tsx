import { useEffect, useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';

const DISMISS_KEY = 'atlas:add-to-home-dismissed';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed(): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    /* storage blocked */
  }
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream;
}

/**
 * GUEST-148: dismissible Add-to-Home-Screen guidance on the stay confirmation hub.
 */
export default function AddToHomeScreenCard() {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(true);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios] = useState(() => isIosSafari());

  useEffect(() => {
    if (isStandalonePwa() || readDismissed()) {
      setHidden(true);
      return undefined;
    }
    setHidden(false);
    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBip);
    return () => window.removeEventListener('beforeinstallprompt', onBip);
  }, []);

  if (hidden) return null;

  const onDismiss = () => {
    writeDismissed();
    setHidden(true);
  };

  const onInstall = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
    onDismiss();
  };

  return (
    <div
      className="rounded-2xl border border-border-subtle bg-bg-surface p-4"
      data-testid="add-to-home-screen-card"
      role="region"
      aria-label={t('sweep.addStayHubToHomeScreen')}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-text-primary">{t('sweep.saveThisStayToYourHome')}</p>
          <p className="mt-1 text-xs text-text-muted leading-relaxed">
            {deferred
              ? 'Install the Atlas stay hub for one-tap gate access and your offline guidebook.'
              : ios
                ? 'On iPhone: tap Share, then “Add to Home Screen”.'
                : 'On Android Chrome: open the menu (⋮) and choose “Install app” or “Add to Home screen”.'}
          </p>
        </div>
        <button
          type="button"
          className="shrink-0 text-text-muted hover:text-text-primary min-h-11 min-w-11"
          aria-label={t('sweep.dismissAddToHomeScreenTips')}
          data-testid="add-to-home-dismiss"
          onClick={onDismiss}
        >
          ×
        </button>
      </div>
      {deferred ? (
        <button
          type="button"
          className="mt-3 w-full min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-fg"
          data-testid="add-to-home-install"
          onClick={() => void onInstall()}
        >
          {t('sweep.addToHomeScreen')}
        </button>
      ) : null}
    </div>
  );
}