import { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';

export interface LocalizedWebsiteStory {
  welcomeHeadline: string | null;
  welcomeSubline: string | null;
  aboutStory: string | null;
  isAutoTranslated: boolean;
}

const storyCache = new Map<string, LocalizedWebsiteStory>();

export function clearLocalizedWebsiteStoryCache(): void {
  storyCache.clear();
}

function parseStoryPayload(data: unknown): LocalizedWebsiteStory | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const welcomeHeadline =
    typeof d.welcomeHeadline === 'string'
      ? d.welcomeHeadline
      : typeof d.websiteWelcomeHeadline === 'string'
        ? d.websiteWelcomeHeadline
        : null;
  const welcomeSubline =
    typeof d.welcomeSubline === 'string'
      ? d.welcomeSubline
      : typeof d.websiteWelcomeSubline === 'string'
        ? d.websiteWelcomeSubline
        : null;
  const aboutStory =
    typeof d.aboutStory === 'string'
      ? d.aboutStory
      : typeof d.websiteStoryText === 'string'
        ? d.websiteStoryText
        : null;
  return {
    welcomeHeadline,
    welcomeSubline,
    aboutStory,
    isAutoTranslated: Boolean(d.isAutoTranslated),
  };
}

/**
 * BNB-118: Shared localized website-story fetcher for front-page hero (Slider) and AboutPage.
 * Caches responses per tenantSlug + locale in memory so language switches back and forth
 * never issue redundant requests, and resets cleanly to null when locale returns to 'en'.
 */
export function useLocalizedWebsiteStory(
  tenantSlug: string | undefined,
  language: string | undefined,
): LocalizedWebsiteStory | null {
  const normSlug = (tenantSlug || '').trim().toLowerCase();
  const normLocale = (language || '').trim().toLowerCase();
  const activeLocale = normLocale && normLocale !== 'en' ? normLocale : undefined;
  const cacheKey = activeLocale && normSlug ? `${normSlug}:${activeLocale}` : null;

  const [story, setStory] = useState<LocalizedWebsiteStory | null>(() =>
    cacheKey ? (storyCache.get(cacheKey) ?? null) : null,
  );

  useEffect(() => {
    if (!activeLocale || !normSlug) {
      setStory(null);
      return;
    }

    const key = `${normSlug}:${activeLocale}`;
    const cached = storyCache.get(key);
    if (cached) {
      setStory(cached);
      return;
    }

    const qs = new URLSearchParams();
    qs.set('tenantSlug', normSlug);
    qs.set('locale', activeLocale);

    let cancelled = false;
    void fetch(buildApiUrl(`/api/public/website-story?${qs.toString()}`), {
      headers: getApiHeaders(normSlug),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const parsed = parseStoryPayload(data);
        if (parsed) {
          storyCache.set(key, parsed);
          setStory(parsed);
        } else {
          setStory(null);
        }
      })
      .catch(() => {
        if (!cancelled) setStory(null);
      });

    return () => {
      cancelled = true;
    };
  }, [normSlug, activeLocale]);

  return activeLocale ? story : null;
}
