import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import SEO from "./SEO";
import { shortLinkMap } from "../config/shortLinks";
import { getTenantBrandName } from "../tenant/displayBrand";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { buildHomeUnitPath, getPropertySlug } from "../utils/navigation";
import { useTranslation } from '@/hooks/useTranslation';

type ShortLinkRedirectProps = {
    /** MKT-034: resolve this code instead of the `:shortCode` URL param (used by a static route that is not `/:shortCode`). */
    code?: string;
};

const ShortLinkRedirect = ({ code }: ShortLinkRedirectProps = {}) => {
  const { t } = useTranslation();
    const brandName = getTenantBrandName();
    const { shortCode: routeShortCode } = useParams<{ shortCode: string }>();
    const shortCode = code ?? routeShortCode;

    const normalizedCode = shortCode?.toLowerCase()?.trim();

    const staticTarget = useMemo(() => {
        if (!normalizedCode) return undefined;
        return shortLinkMap[normalizedCode as keyof typeof shortLinkMap];
    }, [normalizedCode]);

    const [dynamicTarget, setDynamicTarget] = useState<string | null>(null);
    const [isResolving, setIsResolving] = useState<boolean>(!staticTarget && Boolean(normalizedCode));
    const [notFound, setNotFound] = useState<boolean>(false);

    useEffect(() => {
        const slug = normalizedCode;
        if (staticTarget || !slug) {
            setIsResolving(false);
            return;
        }

        let cancelled = false;
        setIsResolving(true);
        setNotFound(false);

        async function resolveTenantSlug() {
            const validSlug = String(slug ?? '').trim();
            if (!validSlug) {
                setNotFound(true);
                setIsResolving(false);
                return;
            }

            try {
                let apiUrl: string;
                try {
                    apiUrl = buildApiUrl('/api/public/listings');
                } catch {
                    apiUrl = '/api/public/listings';
                }

                const response = await fetch(apiUrl, {
                    headers: {
                        ...getApiHeaders(validSlug),
                        Accept: 'application/json',
                    },
                });

                if (cancelled) return;

                if (response.ok) {
                    const data = await response.json();
                    const list = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
                    if (list.length > 0) {
                        const first = list[0];
                        const propSlug = getPropertySlug(
                            first.propertyName ? { property_name: first.propertyName } : { name: first.name }
                        );
                        setDynamicTarget(`${buildHomeUnitPath(propSlug, first.id)}?tenant=${encodeURIComponent(validSlug)}`);
                        setIsResolving(false);
                        return;
                    }
                }

                // Fallback: check /tenants/{slug}/public in case tenant has no published listings yet
                let tenantUrl: string;
                try {
                    tenantUrl = buildApiUrl(`/tenants/${encodeURIComponent(validSlug)}/public`);
                } catch {
                    tenantUrl = `/tenants/${encodeURIComponent(validSlug)}/public`;
                }

                const tenantRes = await fetch(tenantUrl);
                if (cancelled) return;

                if (tenantRes.ok) {
                    setDynamicTarget(`/?tenant=${encodeURIComponent(validSlug)}`);
                    setIsResolving(false);
                    return;
                }

                setNotFound(true);
                setIsResolving(false);
            } catch {
                if (!cancelled) {
                    setNotFound(true);
                    setIsResolving(false);
                }
            }
        }

        void resolveTenantSlug();

        return () => {
            cancelled = true;
        };
    }, [normalizedCode, staticTarget]);

    const targetUrl = staticTarget || dynamicTarget || undefined;

    useEffect(() => {
        const robotsMeta = document.createElement("meta");
        robotsMeta.name = "robots";
        robotsMeta.content = "noindex,follow";
        document.head.appendChild(robotsMeta);

        let canonicalLink: HTMLLinkElement | undefined;

        if (targetUrl) {
            canonicalLink = document.createElement("link");
            canonicalLink.rel = "canonical";
            canonicalLink.href = targetUrl;
            document.head.appendChild(canonicalLink);
        }

        return () => {
            robotsMeta.remove();
            canonicalLink?.remove();
        };
    }, [targetUrl]);

    useEffect(() => {
        if (!targetUrl) return;

        const timer = window.setTimeout(() => {
            window.location.replace(targetUrl);
        }, 400);

        return () => window.clearTimeout(timer);
    }, [targetUrl]);

    if (isResolving) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg-muted px-6">
                <div className="max-w-md w-full bg-bg-surface shadow-level2 rounded-lg p-8 text-center space-y-4">
                    <div className="flex justify-center">
                        <div className="h-12 w-12 rounded-full border-4 border-border-subtle border-t-primary animate-spin" aria-hidden="true" />
                    </div>
                    <SEO title={t('sweep.lookingUpLink', { brandName })} robots="noindex, nofollow" />
                    <h1 className="text-2xl font-semibold text-text-primary">{t('sweep.lookingUpLink2')}</h1>
                </div>
            </div>
        );
    }

    if (!normalizedCode || notFound || !targetUrl) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-bg-muted px-6">
                <SEO title={t('sweep.linkNotFound', { brandName })} robots="noindex, nofollow" />
                <div className="max-w-md w-full bg-bg-surface shadow-level2 rounded-lg p-8 text-center">
                    <h1 className="text-2xl font-semibold text-text-primary mb-4">{t('reviewSubmit.linkNotFoundTitle')}</h1>
                    <p className="text-text-muted mb-6">{t('sweep.weCouldnTFindThatShort', { brandName })}</p>
                    <Link
                        to="/"
                        className="inline-flex items-center justify-center px-4 py-2 rounded-md bg-cta-primary text-[var(--text-on-cta)] hover:bg-cta-secondary transition-colors shadow-level1"
                    >
                        {t('sweep.goToHome')}
                    </Link>
                </div>
            </div>
        );
    }

    const label = staticTarget
        ? (normalizedCode === "penthouse" ? "Penthouse" : `Room ${normalizedCode.toUpperCase()}`)
        : (normalizedCode ? `homestay (${normalizedCode})` : "homestay");

    return (
        <div className="min-h-screen flex items-center justify-center bg-bg-muted px-6">
            <div className="max-w-md w-full bg-bg-surface shadow-level2 rounded-lg p-8 text-center space-y-4">
                <div className="flex justify-center">
                    <div className="h-12 w-12 rounded-full border-4 border-border-subtle border-t-primary animate-spin" aria-hidden="true" />
                </div>
                <SEO title={`Redirecting | ${brandName}`} robots="noindex, nofollow" />
                <h1 className="text-2xl font-semibold text-text-primary">{t('sweep.takingYouTo', { brandName, label })}</h1>
                <p className="text-text-muted break-words">{targetUrl}</p>
                <button
                    type="button"
                    onClick={() => window.location.replace(targetUrl)}
                    className="w-full inline-flex items-center justify-center px-4 py-2 rounded-md bg-cta-primary text-[var(--text-on-cta)] hover:bg-cta-secondary transition-colors shadow-level1"
                >
                    {t('selfCheckIn.continueAction')}
                </button>
            </div>
        </div>
    );
};

export default ShortLinkRedirect;
