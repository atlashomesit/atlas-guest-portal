/**
 * PAY-087: the host's checkout-only logo and accent colour (admin Payments settings). Applied while the checkout page is
 * open and put back when the guest leaves it; no override means the website branding stays.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';

let logoOverride: string | null = null;
const listeners = new Set<() => void>();

function setLogoOverride(next: string | null): void {
  logoOverride = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** The checkout logo while a checkout page with an override is open, otherwise null. Read by the header. */
export function useCheckoutLogo(): string | null {
  return useSyncExternalStore(subscribe, () => logoOverride, () => null);
}

function contrastWithWhite([r, g, b]: number[]): number {
  const [lr, lg, lb] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * lr + 0.7152 * lg + 0.0722 * lb + 0.05);
}

/** Buttons carry white text, so a light brand colour is darkened until that text is readable (4.5:1). Null when not a hex. */
export function contrastSafeAccent(hex: string | null | undefined): string | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex?.trim() ?? '');
  if (!m) return null;
  const full = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  let rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  while (contrastWithWhite(rgb) < 4.5) rgb = rgb.map((v) => Math.floor(v * 0.9));
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function applyAccent(hex: string): () => void {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const channels = rgb.join(' ');
  const values: Record<string, string> = {
    '--cta-primary-rgb': channels,
    '--cta-primary-hover-rgb': rgb.map((v) => Math.max(0, v - 20)).join(' '),
    '--accent-primary-rgb': channels,
    '--accent-primary': hex,
    '--color-primary': hex,
    '--brand-primary': hex,
    '--brand-soft': `rgba(${rgb.join(',')},0.12)`,
  };
  const style = document.documentElement.style;
  const previous = Object.keys(values).map((name) => [name, style.getPropertyValue(name)] as const);
  Object.entries(values).forEach(([name, value]) => style.setProperty(name, value));
  return () => previous.forEach(([name, value]) => (value ? style.setProperty(name, value) : style.removeProperty(name)));
}

/** Loads and applies the override for the page that calls it. Returns the accent colour for the payment window, or null. */
export function useCheckoutBranding(): string | null {
  const [accent, setAccent] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let restore: (() => void) | null = null;
    (async () => {
      try {
        const res = await fetch(buildApiUrl('/api/public/checkout-branding'), { headers: getApiHeaders() });
        if (!res?.ok) return;
        const data = (await res.json()) as { brandColor?: string | null; logoUrl?: string | null };
        if (!active) return;
        const safe = contrastSafeAccent(data?.brandColor);
        if (safe) {
          restore = applyAccent(safe);
          setAccent(safe);
        }
        if (data?.logoUrl?.startsWith('https://')) setLogoOverride(data.logoUrl);
      } catch {
        // The website branding is already on screen; checkout must not depend on this.
      }
    })();
    return () => {
      active = false;
      restore?.();
      setLogoOverride(null);
    };
  }, []);

  return accent;
}
