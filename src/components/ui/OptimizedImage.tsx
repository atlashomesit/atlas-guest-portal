import React from "react";
import {
  buildGuestImageSrcSet,
  sanitizeGuestImageUrl,
  toTransformedGuestImageUrl,
} from "@/utils/guestImageUrl";

const RESPONSIVE_WIDTHS = [480, 768, 1200];

const DEFAULT_SIZES = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw";

const PLACEHOLDER_CLASS =
  "bg-bg-muted bg-[linear-gradient(135deg,color-mix(in_srgb,var(--border-subtle)_55%,transparent)_0%,color-mix(in_srgb,var(--bg-muted)_92%,transparent)_100%)]";

/**
 * TASK-7433 / TASK-7821: Azure Blob Storage ignores imgix-style ?w= / ?auto=format params.
 * Blob URLs are rewritten through `/img` (see `buildGuestImageSrcSet`) rather than this
 * query-param builder. Only emit decorative ?w= srcset for origins that honour it.
 */
// eslint-disable-next-line react-refresh/only-export-components -- co-located srcset helper
export function shouldBuildResponsiveSrcSet(src: string): boolean {
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "https://example.invalid";
    const url = new URL(src, base);
    if (url.hostname.includes("blob.core.windows.net")) return false;
    if (url.pathname === "/img" || url.pathname.startsWith("/img?")) return false;
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return false;
    if (url.pathname.includes("/uploads/")) return false;
    return true;
  } catch {
    return false;
  }
}

// eslint-disable-next-line react-refresh/only-export-components -- co-located srcset helper
export const buildResponsiveSrcSet = (src: string, widths: number[] = RESPONSIVE_WIDTHS) => {
  try {
    if (!shouldBuildResponsiveSrcSet(src)) return undefined;
    const base = typeof window !== "undefined" ? window.location.origin : "https://example.invalid";
    const url = new URL(src, base);

    // Airbnb's image CDN (muscache.com) ignores ?w= and only supports specific discrete im_w values
    // (e.g. 240, 320, 480, 720, 960, 1200, 1440). Standard 768 / 1024 / 1080 return HTTP 404!
    const isAirbnbCdn = url.hostname === "muscache.com" || url.hostname.endsWith(".muscache.com");

    const clampAirbnbWidth = (w: number): number => {
      if (w <= 240) return 240;
      if (w <= 320) return 320;
      if (w <= 480) return 480;
      if (w <= 720 || w === 768) return 720;
      if (w <= 960) return 960;
      return 1200;
    };

    return widths
      .map((width) => {
        const next = new URL(url);
        if (isAirbnbCdn) {
          next.searchParams.set("im_w", String(clampAirbnbWidth(width)));
        } else {
          next.searchParams.set("w", String(width));
          next.searchParams.set("auto", "format");
        }
        return `${next.toString()} ${width}w`;
      })
      .join(", ");
  } catch {
    return undefined;
  }
};

function isExternalHttpUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "https://example.invalid";
    const url = new URL(raw, base);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    return typeof window === "undefined" ? true : url.origin !== window.location.origin;
  } catch {
    return false;
  }
}

export type OptimizedImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet" | "sizes"> & {
  src: string;
  /** GUEST-189: optional secondary listing photos to try if primary fails (e.g. external CDN / ORB). */
  fallbackSrcs?: readonly string[];
  srcSet?: string;
  sizes?: string;
  wrapperClassName?: string;
  showSkeleton?: boolean;
};

export const OptimizedImage = React.forwardRef<HTMLImageElement, OptimizedImageProps>(
  (
    {
      alt,
      className,
      decoding = "async",
      loading = "lazy",
      sizes = DEFAULT_SIZES,
      src,
      fallbackSrcs,
      srcSet,
      wrapperClassName,
      showSkeleton = true,
      fetchPriority,
      referrerPolicy,
      ...props
    },
    forwardedRef,
  ) => {
    const [isLoaded, setIsLoaded] = React.useState(false);
    const [loadFailed, setLoadFailed] = React.useState(false);
    const [useFallbackToRaw, setUseFallbackToRaw] = React.useState(false);
    const [candidateIndex, setCandidateIndex] = React.useState(0);

    const fallbackKey = fallbackSrcs?.join("|") ?? "";
    const resetKey = `${src}|${fallbackKey}`;
    const prevResetKeyRef = React.useRef(resetKey);
    const imgRef = React.useRef<HTMLImageElement | null>(null);

    const setImgNode = React.useCallback(
      (node: HTMLImageElement | null) => {
        imgRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef && typeof forwardedRef === "object") {
          forwardedRef.current = node;
        }
        // TASK-10300104: Sync already-cached images immediately when the DOM node attaches.
        if (node && node.complete && node.naturalWidth > 0) {
          setIsLoaded(true);
          setLoadFailed(false);
        }
      },
      [forwardedRef],
    );

    const candidateSrcs = React.useMemo(() => {
      const out: string[] = [];
      const seen = new Set<string>();
      for (const raw of [src, ...(fallbackSrcs ?? [])]) {
        const safe = sanitizeGuestImageUrl(raw);
        if (safe && !seen.has(safe)) {
          seen.add(safe);
          out.push(safe);
        }
      }
      return out;
      // eslint-disable-next-line react-hooks/exhaustive-deps -- fallbackKey tracks fallbackSrcs contents stably
    }, [src, fallbackKey]);

    const safeSrc = candidateSrcs[candidateIndex];
    const displaySrc = React.useMemo(
      () => {
        if (!safeSrc) return undefined;
        if (useFallbackToRaw) return safeSrc;
        return toTransformedGuestImageUrl(safeSrc, 768) ?? safeSrc;
      },
      [safeSrc, useFallbackToRaw],
    );

    const effectiveReferrerPolicy: React.HTMLAttributeReferrerPolicy | undefined =
      referrerPolicy ?? (isExternalHttpUrl(safeSrc) || isExternalHttpUrl(displaySrc) ? "no-referrer" : undefined);

    const computedSrcSet = React.useMemo(() => {
      if (useFallbackToRaw) return undefined;
      if (candidateIndex === 0 && srcSet != null) return srcSet;
      if (!safeSrc) return undefined;
      const blobSrcSet = buildGuestImageSrcSet(safeSrc);
      if (blobSrcSet) return blobSrcSet;
      return buildResponsiveSrcSet(safeSrc);
    }, [srcSet, safeSrc, useFallbackToRaw, candidateIndex]);

    // TASK-10300104: Only reset when src|fallbackKey actually changes (never on initial mount),
    // and always inspect img.complete && img.naturalWidth > 0 so cached images never stick invisible.
    React.useLayoutEffect(() => {
      const img = imgRef.current;
      const alreadyLoaded = Boolean(img && img.complete && img.naturalWidth > 0);
      if (prevResetKeyRef.current !== resetKey) {
        prevResetKeyRef.current = resetKey;
        setLoadFailed(false);
        setUseFallbackToRaw(false);
        setCandidateIndex(0);
        setIsLoaded(alreadyLoaded);
        return;
      }
      if (alreadyLoaded) {
        setIsLoaded(true);
        setLoadFailed(false);
      }
    }, [resetKey, displaySrc, computedSrcSet, candidateIndex]);

    const showPlaceholder = !safeSrc || loadFailed;
    const hasPositionOverride = Boolean(
      wrapperClassName && /\b(absolute|fixed|sticky|static)\b/.test(wrapperClassName),
    );
    const wrapperPositionClass = hasPositionOverride ? "" : "relative";

    if (showPlaceholder) {
      return (
        <div
          data-testid="optimized-image-fallback"
          className={`${wrapperPositionClass} flex h-full w-full items-center justify-center overflow-hidden ${PLACEHOLDER_CLASS} ${wrapperClassName ?? ""} ${className ?? ""}`.trim()}
          role={alt ? "img" : undefined}
          aria-label={alt || undefined}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-10 w-10 text-[color:color-mix(in_srgb,var(--text-muted)_42%,transparent)]"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.6" />
            <path d="m21 15-4.5-4.5L5 21.5" />
          </svg>
        </div>
      );
    }

    return (
      <div className={`${wrapperPositionClass} block overflow-hidden bg-[color:color-mix(in_srgb,var(--bg-muted)_85%,transparent)] ${wrapperClassName ?? ""}`.trim()}>
        {showSkeleton && (
          <div
            className={`absolute inset-0 bg-[color:color-mix(in_srgb,var(--border-subtle)_55%,var(--bg-surface)_45%)] ${
              isLoaded ? "opacity-0" : "opacity-100"
            }`}
            aria-hidden
          />
        )}
        <img
          {...props}
          ref={setImgNode}
          alt={alt}
          className={`block ${!showSkeleton || isLoaded ? "opacity-100" : "opacity-0"} ${className ?? ""}`.trim()}
          decoding={decoding}
          fetchPriority={fetchPriority}
          loading={loading}
          referrerPolicy={effectiveReferrerPolicy}
          onError={(event) => {
            if (!useFallbackToRaw && safeSrc && displaySrc !== safeSrc) {
              setUseFallbackToRaw(true);
              return;
            }
            if (candidateIndex + 1 < candidateSrcs.length) {
              setCandidateIndex((prev) => prev + 1);
              setUseFallbackToRaw(false);
              setIsLoaded(false);
              return;
            }
            setLoadFailed(true);
            props.onError?.(event);
          }}
          onLoad={(event) => {
            setIsLoaded(true);
            props.onLoad?.(event);
          }}
          sizes={sizes}
          src={displaySrc}
          srcSet={computedSrcSet}
        />
      </div>
    );
  },
);

OptimizedImage.displayName = "OptimizedImage";

export default OptimizedImage;
