import type { ReactNode } from 'react';
import { FaFacebook, FaTwitter, FaYoutube, FaInstagram, FaMapMarkerAlt, FaWhatsapp } from 'react-icons/fa';
import { ImGithub } from 'react-icons/im';
import { IoIosMail, IoIosCall, IoIosArrowForward } from "react-icons/io";
import { footerData } from '../../../data';
import { Link, useLocation } from 'react-router-dom';
import { helpNav, moreNav, primaryNav, resolveNavTo } from '../../../config/navigation';
import { isWordmarkLogo, resolveGuestLogoUrl } from '../../../config/branding';
import { TrustBanner } from './TrustBanner';
import { getTenantContext } from '../../../tenant/tenantContext';
import { hasRazorpayRail } from '../../../tenant/paymentRail';
import { getTenantBrandName } from '../../../tenant/displayBrand';
import { getTenantOverrides, shouldHideAtlasBranding } from '../../../tenant/tenantOverrides';
import { getTenantSlug, isMarketplaceHostname, isMarketplaceMode } from '../../../tenant/tenantResolver';
import PoweredByAtlasLink from '../../PoweredByAtlasLink';
import { getPoweredBySlug } from '../../../tenant/poweredByAtlas';
import { hasRuntimeConfig, getRuntimeConfig } from '../../../runtime-config';
import {
    formatDisplayNumber,
    formatMarketplaceSecondaryNumber,
    getContactEmail,
    getTelLink,
    getWhatsAppLink,
    getGuestFacingPhone,
    getWhatsAppPhone,
    getMarketplaceSecondaryPhone,
    getMarketplaceSecondaryTelLink,
} from '../../../config/contact';
import { useGiftCertificatesEnabled } from '../../../utils/giftCertificateConfig';
import { useTranslation } from '@/hooks/useTranslation';
import MarketplaceLegalBlock from '../../marketplace/MarketplaceLegalBlock';

const iconMap = {
    ImGithub,
    FaTwitter,
    FaFacebook,
    FaInstagram,
    FaYoutube,
    IoIosMail,
    IoIosCall,
    IoIosArrowForward
};

/** Wrap an e-mail address only after the "@" (never mid-word). */
// eslint-disable-next-line react-refresh/only-export-components -- tiny helper co-located with Footer
export function renderEmailWrappableAfterAt(email: string): ReactNode {
    const at = email.indexOf('@');
    if (at < 0) return email;
    return (
        <>
            {email.slice(0, at + 1)}
            <wbr />
            {email.slice(at + 1)}
        </>
    );
}

const FOOTER_NAV_LABEL_KEYS: Record<string, string> = {
    Stays: 'footer.navStays',
    Location: 'footer.navLocation',
    Trips: 'footer.navTrips',
    Help: 'footer.help',
    Gallery: 'footer.navGallery',
    Amenities: 'footer.navAmenities',
    'About Us': 'footer.navAboutUs',
    Articles: 'footer.navArticles',
    Offers: 'footer.navOffers',
    'Corporate & Monthly Stays': 'footer.navCorporateStays',
    Policies: 'footer.policies',
    FAQs: 'footer.navFaqs',
    Terms: 'footer.terms',
    Privacy: 'footer.privacy',
    Contact: 'footer.contact',
};

const Footer = () => {
    const { t } = useTranslation();
    const translateNavLabel = (label: string) => {
        const key = FOOTER_NAV_LABEL_KEYS[label];
        return key ? t(key) : label;
    };
    const tenant = getTenantContext();
    const location = useLocation();
    // TASK-10299142: same marketplace predicate the Navbar uses, so the Stays link behaves alike in both places.
    const isMarketplaceNav = (location.search ?? '').includes('brand=atlastays') || isMarketplaceMode() || isMarketplaceHostname();
    const navCtx = { marketplace: isMarketplaceNav, search: location.search };
    const navTo = (to: string) => resolveNavTo({ label: to, to }, navCtx);
    const brandName = isMarketplaceNav ? 'Atlastays' : getTenantBrandName();
    const socialLabelByIcon: Record<string, string> = {
        FaFacebook: t('footer.visitOnPlatform', { brand: brandName, platform: 'Facebook' }),
        FaInstagram: t('footer.visitOnPlatform', { brand: brandName, platform: 'Instagram' }),
        FaTwitter: t('footer.visitOnPlatform', { brand: brandName, platform: 'X' }),
        FaYoutube: t('footer.visitOnPlatform', { brand: brandName, platform: 'YouTube' }),
        ImGithub: t('footer.visitOnPlatform', { brand: brandName, platform: 'GitHub' }),
    };
    // TASK-7428 / TASK-10300106: gate only the Razorpay payment-processor credit strictly on hasRazorpayRail.
    const showPaymentProcessorCredit = hasRazorpayRail(tenant);
    const slug =
        tenant?.slug ||
        getTenantSlug({
            fallbackSlug: hasRuntimeConfig() ? getRuntimeConfig().tenantKey : undefined,
        });
    const overrides = getTenantOverrides(slug);
    const giftCertificatesEnabled = useGiftCertificatesEnabled(slug, !isMarketplaceNav);
    const hideAtlasBranding = shouldHideAtlasBranding(tenant, overrides);
    const logoSrc = overrides.hideLogo
        ? ""
        : resolveGuestLogoUrl({
            overrideLogoUrl: overrides.logoUrl,
            tenantLogoUrl: tenant?.logoUrl,
            slug,
        });
    // GUEST-204: the only logo on hand for atlastays.com is a host's lockup, so the marketplace footer shows its name only.
    const showLogo = !isMarketplaceNav && Boolean(logoSrc);
    // RA-006 §3.5: footer brand always prefers the tenant's own name. Atlas-specific
    // copy is reached only on the Atlas marketplace root where hideAtlasBranding=false.
    const footerBrand = brandName;
    const footerTagline = isMarketplaceNav
        ? t('footer.taglineMarketplace')
        : hideAtlasBranding
            ? (tenant?.tagline?.trim() || t('footer.taglineTenantDefault'))
            : (tenant?.tagline?.trim() || t('footer.taglineAtlasDefault'));
    const year = new Date().getFullYear();
    // TASK-10299421: every published host site carries the link (ships ON, no hide switch until the founder rules);
    // the Atlas marketplace itself is Atlas, not a host site, so it does not credit itself.
    // The check-in page carries its own utm_medium=checkin line, so the footer skips that route.
    const poweredBySlug = location.pathname.startsWith('/check-in') ? null : getPoweredBySlug();
    const showPoweredBy = Boolean(poweredBySlug) && !isMarketplaceNav;

    const socialLinks = Array.isArray(footerData?.socialLinks) ? footerData.socialLinks : [];

    // TASK-7192: single guest-facing phone so tel: matches the WhatsApp booking handoff.
    const phoneOpts = isMarketplaceNav ? { marketplace: true } : undefined;
    const businessPhone = getGuestFacingPhone("business", phoneOpts);
    const secondaryPhone = isMarketplaceNav ? getMarketplaceSecondaryPhone(phoneOpts) : "";
    const whatsappDigits = getWhatsAppPhone("business", phoneOpts);
    const showWhatsAppRow = Boolean(whatsappDigits) && whatsappDigits !== businessPhone;
    // eslint-disable-next-line atlas-brand/no-atlas-string-leak -- marketplace root support email; gated on isMarketplaceNav so white-label tenant sites always use getContactEmail()
    const email = isMarketplaceNav ? "support@atlastays.com" : getContactEmail();

    type LocateRow = { key: string; icon: ReactNode; content: ReactNode };
    const locateRows: LocateRow[] = [];
    if (overrides.contact?.address?.trim()) {
        locateRows.push({
            key: "address",
            icon: <FaMapMarkerAlt className="shrink-0 text-base" aria-hidden />,
            content: <span className="text-left">{overrides.contact.address.trim()}</span>,
        });
    }
    if (email) {
        locateRows.push({
            key: "email",
            icon: <IoIosMail className="shrink-0 text-lg" aria-hidden />,
            content: (
                <a href={`mailto:${email}`} className="inline-flex min-h-11 items-center break-normal text-left hover:text-[var(--footer-link-hover)]">
                    {renderEmailWrappableAfterAt(email)}
                </a>
            ),
        });
    }
    if (businessPhone) {
        locateRows.push({
            key: "phone",
            icon: <IoIosCall className="shrink-0 text-lg" aria-hidden />,
            content: (
                <a href={getTelLink("business", phoneOpts)} className="inline-flex min-h-11 items-center text-left hover:text-[var(--footer-link-hover)]">
                    {formatDisplayNumber("business", phoneOpts)}{isMarketplaceNav && secondaryPhone ? ` (${t("marketplaceLegal.primaryPhoneLabel")})` : ""}
                </a>
            ),
        });
    }
    if (isMarketplaceNav && secondaryPhone && secondaryPhone !== businessPhone) {
        locateRows.push({
            key: "phone-secondary",
            icon: <IoIosCall className="shrink-0 text-lg" aria-hidden />,
            content: (
                <a href={getMarketplaceSecondaryTelLink(phoneOpts)} className="inline-flex min-h-11 items-center text-left hover:text-[var(--footer-link-hover)]">
                    {formatMarketplaceSecondaryNumber(phoneOpts)} ({t("marketplaceLegal.secondaryPhoneLabel")})
                </a>
            ),
        });
    }
    if (showWhatsAppRow) {
        locateRows.push({
            key: "whatsapp",
            icon: <FaWhatsapp className="shrink-0 text-lg" aria-hidden />,
            content: (
                <a
                    href={getWhatsAppLink("business", phoneOpts)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center text-left hover:text-[var(--footer-link-hover)]"
                >
                    {t('footer.whatsappLabel')} +91-{whatsappDigits}
                </a>
            ),
        });
    }

    return (
        <>
        <TrustBanner />
        <footer
            className='pt-14 md:pt-20 pb-[calc(7rem+var(--safe-area-bottom,env(safe-area-inset-bottom,0px)))] md:pb-[calc(6rem+var(--safe-area-bottom,env(safe-area-inset-bottom,0px)))] max-sm:pb-[calc(13rem+var(--safe-area-bottom,env(safe-area-inset-bottom,0px))+var(--pp-sticky-bar-offset,0px)+var(--atlas-cookie-bar-h,0px))] px-[max(5%,env(safe-area-inset-left,0px))] text-[var(--footer-text)] border-t border-[color:var(--border-subtle)]'
            style={{ background: 'var(--footer-bg)' }}
        >
            <div className='max-w-luxury mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8 lg:gap-10 lg:items-start'>
                <div className='flex flex-col gap-3 items-center lg:items-start'>
                    {showLogo && (
                        <img
                            data-testid="footer-brand-logo"
                            className={`rounded-md object-contain h-24 w-24 ${isWordmarkLogo(logoSrc) ? 'bg-[var(--bg-primary)] p-2.5' : ''}`}
                            src={logoSrc}
                            alt={footerBrand}
                            width={96}
                            height={96}
                            loading="lazy"
                            decoding="async"
                        />
                    )}
                    <p className='text-sm leading-relaxed text-[var(--footer-link)]'>{footerTagline}</p>
                    {tenant?.isGstVerified && (
                        <span className='inline-flex items-center gap-1.5 text-xs font-medium text-[var(--support-success-text)] border border-[color:color-mix(in_srgb,var(--support-success-text)_40%,transparent)] rounded-full px-2.5 py-0.5' title={t('footer.gstVerifiedTitle')}>
                            <svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='currentColor' className='w-3.5 h-3.5' aria-hidden='true'><path fillRule='evenodd' d='M16.403 12.652a3 3 0 0 0 0-5.304 3 3 0 0 0-3.75-3.751 3 3 0 0 0-5.305 0 3 3 0 0 0-3.751 3.751 3 3 0 0 0 0 5.305 3 3 0 0 0 3.751 3.75 3 3 0 0 0 5.305 0 3 3 0 0 0 3.75-3.75Zm-2.546-4.46a.75.75 0 0 0-1.214-.883l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z' clipRule='evenodd'/></svg>
                            {t('footer.gstVerified')}
                        </span>
                    )}
                    {/* RA-006: white-label tenants must not show Atlas's social profiles. */}
                    {!hideAtlasBranding && (
                        <div className='flex text-lg gap-2 text-[color:var(--footer-link)]'>
                            {socialLinks.map(({ icon, link }, index) => {
                                const IconComponent = iconMap[icon];
                                const ariaLabel = socialLabelByIcon[icon] ?? t('footer.openSocialProfile');
                                return (
                                    <a
                                        key={index}
                                        href={link}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={ariaLabel}
                                        title={ariaLabel}
                                        className='inline-flex min-h-11 min-w-11 items-center justify-center rounded-full hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] transition-colors'
                                    >
                                        <IconComponent className='cursor-pointer' />
                                    </a>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className='text-center lg:text-left'>
                    <h2 className='font-display text-lg font-semibold mb-2 text-[var(--footer-heading)] leading-tight' style={{ fontFamily: 'var(--font-family-display)' }}>{t('footer.quickLinks')}</h2>
                    <div className='flex flex-col gap-0.5 text-base max-sm:grid max-sm:grid-cols-2'>
                        {primaryNav.filter((item) => !item.hidden).map((item) => (
                            <Link key={item.label} to={resolveNavTo(item, navCtx)} className='inline-flex min-h-11 items-center justify-center lg:justify-start text-[var(--footer-link)] hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'>
                                {translateNavLabel(item.label)}
                            </Link>
                        ))}
                        {giftCertificatesEnabled && (
                            <Link
                                to={navTo('/gift-certificates')}
                                data-testid="footer-gift-certificates-link"
                                className='inline-flex min-h-11 items-center justify-center lg:justify-start text-[var(--footer-link)] hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'
                            >
                                {t('footer.giftCertificates')}
                            </Link>
                        )}
                        <Link to={navTo('/sitemap')} className='inline-flex min-h-11 items-center justify-center lg:justify-start text-[var(--footer-link)] hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'>{t('footer.sitemap')}</Link>
                    </div>
                </div>

                <div className='text-center lg:text-left'>
                    <h2 className='font-display text-lg font-semibold mb-2 text-[var(--footer-heading)] leading-tight' style={{ fontFamily: 'var(--font-family-display)' }}>{t('footer.more')}</h2>
                    <div className='flex flex-col gap-0.5 text-base'>
                        {moreNav.filter((item) => !item.hidden).map((item) => (
                            item.external ? (
                                <a key={item.label} href={item.to} target="_blank" rel="noopener noreferrer" className='inline-flex min-h-11 items-center justify-center lg:justify-start text-[var(--footer-link)] hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'>
                                    {translateNavLabel(item.label)}
                                </a>
                            ) : (
                                <Link key={item.label} to={resolveNavTo(item, navCtx)} className='inline-flex min-h-11 items-center justify-center lg:justify-start text-[var(--footer-link)] hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'>
                                    {translateNavLabel(item.label)}
                                </Link>
                            )
                        ))}
                    </div>
                </div>

                <div className="text-center lg:text-left">
                    <h2 className="font-display text-lg font-semibold mb-2 text-[var(--footer-heading)] leading-tight" style={{ fontFamily: 'var(--font-family-display)' }}>{t('footer.help')}</h2>
                    <div className="text-base flex flex-col gap-0.5">
                        {helpNav.map((item) => (
                            <Link key={item.label} to={resolveNavTo(item, navCtx)} className="inline-flex min-h-11 items-center justify-center lg:justify-start text-[var(--footer-link)] hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors">
                                {translateNavLabel(item.label)}
                            </Link>
                        ))}
                    </div>
                </div>

                <div className="text-center lg:text-left min-w-0">
                    <h2 className="font-display text-lg font-semibold mb-2 text-[var(--footer-heading)] leading-tight" style={{ fontFamily: 'var(--font-family-display)' }}>{t('footer.locateUs')}</h2>
                    <ul className="m-0 flex list-none flex-col gap-1 p-0 text-base text-[var(--footer-link)]">
                        {locateRows.map((row) => (
                            <li key={row.key} className="flex min-h-11 flex-row items-center justify-center gap-3 lg:justify-start">
                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-[var(--footer-link)] [&_svg]:block">
                                    {row.icon}
                                </span>
                                <span className="min-w-0 leading-snug text-center lg:text-left">{row.content}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            </div>

            <div className='flex flex-col sm:flex-row items-center justify-center gap-2 text-sm text-center mt-12 md:mt-16 pt-8 border-t border-white/10 text-[var(--footer-link)]'>
                <div className='flex items-center gap-x-2 gap-y-1 flex-wrap justify-center'>
                    <span className='inline-flex min-h-11 items-center max-sm:basis-full max-sm:justify-center'>
                        © {year} {footerBrand}
                    </span>
                    <span className='hidden sm:inline' aria-hidden='true'>|</span>
                    <Link to={navTo('/policies')} className='inline-flex min-h-11 items-center px-1 hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'>{t('footer.policies')}</Link>
                    <span aria-hidden='true'>|</span>
                    <Link to={navTo('/terms')} className='inline-flex min-h-11 items-center px-1 hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'>{t('footer.terms')}</Link>
                    <span aria-hidden='true'>|</span>
                    <Link to={navTo('/privacy')} className='inline-flex min-h-11 items-center px-1 hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'>{t('footer.privacy')}</Link>
                    <span aria-hidden='true'>|</span>
                    <Link to={navTo('/contact')} className='inline-flex min-h-11 items-center px-1 hover:text-[var(--footer-link-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-link-hover)] rounded transition-colors'>{t('footer.contact')}</Link>
                    {showPoweredBy && (<>
                        <span className='max-sm:hidden' aria-hidden='true'>|</span>
                        <PoweredByAtlasLink slug={poweredBySlug} medium="tenant-site" />
                    </>)}
                </div>
            </div>

            {/* GUEST-200: who runs atlastays.com (hidden on host sites and until the facts are set) */}
            <MarketplaceLegalBlock marketplace={isMarketplaceNav} className="mt-6 text-[var(--footer-link)]" />

            {/* TASK-10298995: Legal disclaimer with valid route links */}
            <div
                data-testid="footer-legal-disclaimer"
                className="mt-3 text-xs text-center text-[var(--footer-link)] max-w-2xl mx-auto"
            >
                {t('footer.legalAgreePrefix')}{' '}
                <Link to={navTo('/terms')} className="underline max-sm:py-3.5 hover:text-[var(--footer-link-hover)] transition-colors">
                    {t('footer.termsAndConditions')}
                </Link>{' '}
                {t('footer.andWord')}{' '}
                <Link to={navTo('/privacy')} className="underline max-sm:py-3.5 hover:text-[var(--footer-link-hover)] transition-colors">
                    {t('footer.privacyPolicyTitle')}
                </Link>
                . {t('footer.legalInquiriesPrefix')}{' '}
                <Link to={navTo('/contact')} className="underline max-sm:py-3.5 hover:text-[var(--footer-link-hover)] transition-colors">
                    {t('footer.contactPage')}
                </Link>
                .
            </div>

            {/* TASK-4161: Consumer Protection (E-Commerce) Rules 2020 disclosure — custom-domain
                white-label tenants only. Must show: merchant-of-record legal name, grievance
                contact, booking-engine credit, and Razorpay payment processor credit. */}
            {tenant?.legalContactPack?.isCustomDomain && (
                <div
                    data-testid="mor-disclosure"
                    className='mt-8 pt-6 border-t border-white/10 text-xs text-[var(--footer-link)] text-center space-y-1'
                >
                    <p>
                        {t('footer.tradeName')}:{' '}
                        <strong>{tenant.legalContactPack.displayName ?? footerBrand}</strong>
                        {' · '}
                        {t('footer.legalName')}:{' '}
                        <strong>{tenant.legalContactPack.legalName ?? footerBrand}</strong>.
                    </p>
                    <p>
                        {t('footer.bookingsFulfilledBy')}{' '}
                        <strong>{tenant.legalContactPack.legalName ?? footerBrand}</strong>.
                        {(tenant.legalContactPack.contactEmail || businessPhone) && (
                            <span>
                                {' '}{t('footer.contact')}:{' '}
                                {tenant.legalContactPack.contactEmail && (
                                    <a
                                        href={`mailto:${encodeURIComponent(tenant.legalContactPack.contactEmail)}`}
                                        className='hover:text-[var(--footer-link-hover)] transition-colors'
                                    >
                                        {tenant.legalContactPack.contactEmail}
                                    </a>
                                )}
                                {tenant.legalContactPack.contactEmail && businessPhone && ' · '}
                                {businessPhone && (
                                    <a
                                        href={getTelLink()}
                                        className='hover:text-[var(--footer-link-hover)] transition-colors'
                                    >
                                        {formatDisplayNumber()}
                                    </a>
                                )}
                            </span>
                        )}
                    </p>
                    {/* TASK-4161 disclosure, TASK-7428 partial gate: the booking-engine credit is
                        unconditional (Atlas PMS runs this site either way). The payment-processor
                        credit is a statement about how the guest's money moves, so it renders only
                        when an online gateway actually takes the payment — on a WhatsApp-handoff /
                        pay-on-arrival tenant no payment is processed on this site, and naming a
                        processor there is itself a misleading representation rather than a
                        required disclosure. */}
                    <p>
                        {t('footer.bookingEngineBy')} <strong>Atlas PMS</strong>
                        {showPaymentProcessorCredit && (
                            <> · {t('footer.paymentsSecuredBy')} <strong>Razorpay</strong></>
                        )}
                    </p>
                </div>
            )}

        </footer>
        </>
    );
};

export default Footer;
