import CommonBanner from "../../components/commonComponents/banner/CommonBanner";
import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
    formatDisplayNumber,
    formatMarketplaceSecondaryNumber,
    getContactEmail,
    getMarketplaceSecondaryTelLink,
    getMarketplaceSecondaryWhatsAppLink,
    getTelLink,
    getWhatsAppLink,
} from "../../config/contact";
import { ctaNav } from "../../config/navigation";
import { Card } from "../../components/ui/Card";
import { Typography } from "../../components/ui/Typography";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { postPlatformComplaint } from "../../api/platformComplaints";
import ErrorBoundary from "../../components/ErrorBoundary";
import { toast } from "react-toastify";
import { logUserAction, reportError } from "../../lib/monitoring";
import { messageFromApiResponse } from "../../utils/serverErrorFromResponse";
import { getMarketplaceSupportEmail, getSiteBrandName, isMarketplaceSite } from "../../tenant/displayBrand";
import { useTenantListings } from "../../hooks/useTenantListings";
import SEO from "../../components/SEO";
import { useTranslation } from "@/hooks/useTranslation";

import "./ContactUs.css";
import { guestErrorText } from "@/utils/serverReason";
import { MARKETPLACE_LEGAL } from "../../config/marketplaceLegal";
import MarketplaceLegalBlock from "../../components/marketplace/MarketplaceLegalBlock";
import ComplaintContact from "../../components/marketplace/ComplaintContact";

type StatusMessage = {
    type: "info" | "success" | "error";
    text: string;
};

const ContactUs = () => {
    const { t } = useTranslation();
    const location = useLocation();
    const isMarketplace = isMarketplaceSite() || (location.search ?? "").includes("brand=atlastays");
    const phoneOpts = isMarketplace ? { marketplace: true } : undefined;
    const displayNumber = formatDisplayNumber("business", phoneOpts);
    const telHref = getTelLink("business", phoneOpts);
    const whatsappHref = getWhatsAppLink("business", phoneOpts);
    const secondaryDisplayNumber = isMarketplace ? formatMarketplaceSecondaryNumber(phoneOpts) : "";
    const secondaryTelHref = isMarketplace ? getMarketplaceSecondaryTelLink(phoneOpts) : "";
    const secondaryWhatsappHref = isMarketplace ? getMarketplaceSecondaryWhatsAppLink(phoneOpts) : "";
    const contactEmail = isMarketplace ? getMarketplaceSupportEmail() : getContactEmail();
    // G2: a host with no saved address gets no e-mail rows at all (they were a dead "mailto:" link and an empty block).
    const hasEmail = contactEmail.trim().length > 0;
    const tenantLabel = getSiteBrandName();
    const { properties } = useTenantListings();

    const activeDestinations = React.useMemo(() => {
        const locations = properties
            .map(p => {
                const loc = p.property_location;
                if (!loc) return null;
                return loc.split(',')[0].trim();
            })
            .filter((loc): loc is string => Boolean(loc));
        return Array.from(new Set(locations)).sort();
    }, [properties]);

    const [formData, setFormData] = useState({
        name: "",
        email: "",
        contactnumber: "",
        destination: "",
        description: "",
    });

    const [statusMessage, setStatusMessage] = useState<StatusMessage | null>(null);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();

        if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
            toast.error(t('r5.contact.emailInvalid'));
            return;
        }
        if (formData.contactnumber && formData.contactnumber.replace(/\D/g, '').length < 10) {
            toast.error(t('r5.contact.phoneInvalid'));
            return;
        }

        setStatusMessage({ type: "info", text: "Sending your message..." });

        try {
            // GUEST-206: on atlastays.com the message goes to the Atlas team, not to a host.
            const response = isMarketplace
                ? await postPlatformComplaint({
                    kind: "message",
                    name: formData.name,
                    email: formData.email,
                    phone: formData.contactnumber,
                    description: formData.destination ? `${formData.destination}: ${formData.description}` : formData.description,
                })
                : await fetch(buildApiUrl("/api/contact"), {
                    method: "POST",
                    headers: { "Content-Type": "application/json", ...getApiHeaders() },
                    body: JSON.stringify(formData),
                });

            if (!response.ok) {
                const message = await messageFromApiResponse(response);
                const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
                toast.error(message);
                setStatusMessage({
                    type: "error",
                    text: `${message}${data?.queued ? " We've queued your request and will retry." : ""} Please try again or contact us through phone or WhatsApp.`,
                });
                logUserAction("contact_form_submitted", { status: "failed", feature: "contact-form" });
                return;
            }

            const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;

            logUserAction("contact_form_submitted", { status: "success", feature: "contact-form" });
            if (data?.queued) {
                toast.info(t('r5.contact.queuedToast'));
                setStatusMessage({
                    type: "info",
                    text: "Your request is queued while email delivery is offline. We'll reach out shortly.",
                });
            } else {
                toast.success(t('r5.contact.sentToast'));
                setStatusMessage({ type: "success", text: "Message sent successfully!" });
            }

            setFormData({ name: "", email: "", contactnumber: "", destination: "", description: "" });
        } catch (error) {
            reportError(error, { feature: "contact-form" });
            const message = guestErrorText(error, "We couldn't send your message right now. Please try again or call us.");
            toast.error(message);
            setStatusMessage({
                type: "error",
                text: `${message} Please try again or contact us through phone or WhatsApp.`,
            });
        }
    };

    return (
        <section className="contact-page">
            <SEO
                title={t('r5.contact.seoTitle', { tenant: tenantLabel })}
                description={t('r5.contact.seoDescription', { tenant: tenantLabel })}
                url="/contact"
            />
            <div className="contact-title"><CommonBanner image="" PageName={t("contactUs.bannerTitle")} /></div>
            <div className="contact-grid">
<div className="contact-intro flex flex-col justify-between space-y-8">
                            <div className="space-y-4">
                                <Typography variant="h2">{t("contactUs.readyToHelp")}</Typography>
                                <Typography variant="subtitle">
                                    {t("contactUs.introSubtitle")}
                                </Typography>
                            </div>
<a className="contact-note-jump" href="#name" onClick={(event) => { if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); const input = document.getElementById("name"); input?.focus({ preventScroll: true }); input?.scrollIntoView({ block: "center" }); window.history.replaceState(null, "", "#name"); }}>{t("contactUs.sendUsNote")} ↓</a>
                            <div className="flex flex-col sm:flex-row gap-4">
                                <a
                                    href={whatsappHref}
                                    aria-label={t('r5.contact.whatsappAria', { number: displayNumber, tenant: tenantLabel })}
                                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-cta-secondary text-[var(--text-on-cta)] px-6 py-3 font-semibold shadow-md hover:shadow-lg transition-all duration-250 hover:scale-105"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    WhatsApp {displayNumber}
                                </a>
                                <a
                                    href={telHref}
                                    aria-label={t('r5.contact.callAria', { number: displayNumber, tenant: tenantLabel })}
                                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-cta-primary text-[var(--text-on-cta)] px-6 py-3 font-semibold shadow-md hover:shadow-lg transition-all duration-250 hover:scale-105"
                                >
                                    {t("contactUs.callLabel")} {displayNumber}
                                </a>
                                {hasEmail && (
                                <a
                                    href={`mailto:${contactEmail}`}
                                    aria-label={t('r5.contact.emailAria', { email: contactEmail })}
                                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-cta-primary text-cta-primary bg-bg-surface px-6 py-3 font-semibold shadow-md hover:shadow-lg transition-all duration-250 hover:scale-105"
                                >
                                    {t("confirmation.emailUs")}
                                </a>
                                )}
                            </div>
                            {hasEmail && (
                            <Typography variant="muted" className="flex flex-wrap items-center gap-x-1.5">
                                <span>{t("contactUs.preferEmail")}</span>
                                <a className="inline-flex min-h-[44px] items-center text-cta-primary font-semibold hover:underline break-all" href={`mailto:${contactEmail}`}>
                                    {contactEmail}
                                </a>
                            </Typography>
                            )}
                        </div>
<Card className="contact-form space-y-6">
                        <div className="space-y-3 text-center">
                            <Typography variant="h2">{t("contactUs.sendUsNote")}</Typography>
                            <Typography variant="subtitle">{t("contactUs.formSubtitle")}</Typography>
                        </div>
                        {statusMessage && (
                            <div
                                role="status"
                                className={`rounded-lg border px-5 py-4 text-sm font-medium ${
                                    statusMessage.type === "success"
                                        ? "border-green-200 bg-green-50 text-green-800"
                                        : statusMessage.type === "error"
                                            ? "border-red-200 bg-red-50 text-red-800"
                                            : "border-amber-200 bg-amber-50 text-amber-800"
                                }`}
                            >
                                {statusMessage.text}
                            </div>
                        )}
                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="space-y-2">
                                <label htmlFor="name" className="block text-base font-semibold text-text-primary">{t("contactUs.nameLabel")}</label>
                                <Input
                                    id="name"
                                    type="text"
                                    name="name"
                                    placeholder={t("contactUs.namePlaceholder")}
                                    value={formData.name}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="email" className="block text-base font-semibold text-text-primary">{t("checkout.email")}</label>
                                <Input
                                    id="email"
                                    type="email"
                                    name="email"
                                    placeholder={t("contactUs.emailPlaceholder")}
                                    value={formData.email}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="contactnumber" className="block text-base font-semibold text-text-primary">{t("checkout.phone")}</label>
                                <Input
                                    id="contactnumber"
                                    type="tel"
                                    name="contactnumber"
                                    placeholder={t("contactUs.phonePlaceholder")}
                                    value={formData.contactnumber}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="destination" className="block text-base font-semibold text-text-primary">{t("contactUs.destinationLabel")}</label>
                                <Input
                                    as="select"
                                    id="destination"
                                    name="destination"
                                    value={formData.destination}
                                    onChange={handleChange}
                                    required
                                >
                                    <option value="">{t("contactUs.selectDestination")}</option>
                                    {activeDestinations.map((dest) => (
                                        <option key={dest} value={dest}>
                                            {dest}
                                        </option>
                                    ))}
                                </Input>
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="description" className="block text-base font-semibold text-text-primary">{t("contactUs.messageLabel")}</label>
                                <Input
                                    as="textarea"
                                    id="description"
                                    name="description"
                                    placeholder={t("contactUs.messagePlaceholder")}
                                    value={formData.description}
                                    onChange={handleChange}
                                    required
                                    rows={6}
                                />
                            </div>
                            <Button type="submit" fullWidth disabled={statusMessage?.type === "info"} className="mt-6">
                                {t("contactUs.sendMessage")}
                            </Button>
                        </form>
                    </Card>
<Card className="contact-direct flex flex-col space-y-8 h-fit">
                            <div className="space-y-3">
                                <Typography variant="muted" className="tracking-wider uppercase text-xs font-semibold">{t("contactUs.directLines")}</Typography>
                                <Typography variant="h3">{t("contactUs.businessDesk")}</Typography>
                            </div>
                            <div className="space-y-6">
                                <div className="space-y-2">
                                    <Typography variant="muted" className="text-xs font-semibold uppercase">{t("contactUs.callLabel")}</Typography>
                                    <div className="flex flex-col items-start">
                                        <a className="inline-flex min-h-[44px] items-center font-semibold text-lg text-cta-primary hover:text-cta-primary/80 transition" href={telHref}>
                                            {displayNumber}{isMarketplace && secondaryDisplayNumber ? ` (${t("marketplaceLegal.primaryPhoneLabel")})` : ""}
                                        </a>
                                        {isMarketplace && secondaryTelHref && secondaryDisplayNumber && (
                                            <a className="inline-flex min-h-[44px] items-center font-semibold text-base text-cta-primary hover:text-cta-primary/80 transition" href={secondaryTelHref}>
                                                {secondaryDisplayNumber} ({t("marketplaceLegal.secondaryPhoneLabel")})
                                            </a>
                                        )}
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Typography variant="muted" className="text-xs font-semibold uppercase">WhatsApp</Typography>
                                    <div className="flex flex-col items-start">
                                        <a className="inline-flex min-h-[44px] items-center font-semibold text-lg text-cta-primary hover:text-cta-primary/80 transition" href={whatsappHref} target="_blank" rel="noopener noreferrer">
                                            {displayNumber}{isMarketplace && secondaryDisplayNumber ? ` (${t("marketplaceLegal.primaryPhoneLabel")})` : ""}
                                        </a>
                                        {isMarketplace && secondaryWhatsappHref && secondaryDisplayNumber && (
                                            <a className="inline-flex min-h-[44px] items-center font-semibold text-base text-cta-primary hover:text-cta-primary/80 transition" href={secondaryWhatsappHref} target="_blank" rel="noopener noreferrer">
                                                {secondaryDisplayNumber} ({t("marketplaceLegal.secondaryPhoneLabel")})
                                            </a>
                                        )}
                                    </div>
                                </div>
                                {hasEmail && (
                                <div className="space-y-2">
                                    <Typography variant="muted" className="text-xs font-semibold uppercase">{t("checkout.email")}</Typography>
                                    <a className="inline-flex min-h-[44px] items-center font-semibold text-lg text-cta-primary hover:text-cta-primary/80 transition break-all" href={`mailto:${contactEmail}`}>
                                        {contactEmail}
                                    </a>
                                </div>
                                )}
                                {isMarketplace && MARKETPLACE_LEGAL.legalName.trim() && MARKETPLACE_LEGAL.headOfficeAddress.trim() && (
                                <div className="space-y-1 pt-2 border-t border-border-subtle" data-testid="contact-marketplace-registered-office">
                                    <Typography variant="muted" className="text-xs font-semibold uppercase">{t("marketplaceLegal.headOffice")}</Typography>
                                    <p className="font-semibold text-text-primary">{MARKETPLACE_LEGAL.legalName.trim()}</p>
                                    <p className="text-sm text-text-muted">{MARKETPLACE_LEGAL.headOfficeAddress.trim()}</p>
                                </div>
                                )}
                            </div>
                            <div className="pt-4 border-t border-border-subtle">
                                <Typography variant="muted" className="text-sm">{t("contactUs.ownerEscalationNote")}</Typography>
                            </div>
                        </Card>
<Card className="contact-quick space-y-8 h-fit">
                        <div className="space-y-3">
                            <Typography variant="muted" className="tracking-wider uppercase text-xs font-semibold">{t("contactUs.quickLinks")}</Typography>
                            <Typography variant="h3">{t("contactUs.findAnswersFaster")}</Typography>
                            <Typography variant="subtitle">{t("contactUs.jumpToPages")}</Typography>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <Link to="/policies" aria-label={t('r5.contact.policiesAria')} className="inline-flex min-h-[44px] items-center justify-center px-4 py-3 rounded-lg border border-border-subtle bg-bg-surface hover:border-cta-primary hover:bg-cta-primary/5 font-semibold text-text-primary transition-colors duration-250 text-center text-sm">{t("footer.policies")}</Link>
                            <Link to="/faq" aria-label={t('r5.contact.faqAria')} className="inline-flex min-h-[44px] items-center justify-center px-4 py-3 rounded-lg border border-border-subtle bg-bg-surface hover:border-cta-primary hover:bg-cta-primary/5 font-semibold text-text-primary transition-colors duration-250 text-center text-sm">{t("footer.navFaqs")}</Link>
                            <Link to="/terms" aria-label={t('r5.contact.termsAria')} className="inline-flex min-h-[44px] items-center justify-center px-4 py-3 rounded-lg border border-border-subtle bg-bg-surface hover:border-cta-primary hover:bg-cta-primary/5 font-semibold text-text-primary transition-colors duration-250 text-center text-sm">{t("footer.terms")}</Link>
                            <Link to={ctaNav.to} aria-label={t('r5.contact.bookAria', { tenant: tenantLabel })} className="inline-flex min-h-[44px] items-center justify-center px-4 py-3 rounded-lg border border-border-subtle bg-bg-surface hover:border-cta-primary hover:bg-cta-primary/5 font-semibold text-text-primary transition-colors duration-250 text-center text-sm">{t("bookingWidget.book")}</Link>
                        </div>
                        <div className="bg-bg-surface border border-dashed border-cta-primary/30 rounded-lg p-5 text-sm text-text-muted space-y-2">
                            <p className="font-semibold text-text-primary">{t("contactUs.quickResponse")}</p>
                            <p>{t("contactUs.whatsappForConfirmations", { phone: displayNumber })}</p>
                        </div>
                    </Card>
            </div>
            <MarketplaceLegalBlock
                marketplace={isMarketplace}
                className="mx-4 sm:mx-auto mt-6 max-w-2xl rounded-2xl border border-border-subtle bg-bg-surface p-5 text-text-muted shadow-level1"
            />
            <ComplaintContact marketplace={isMarketplace} />
        </section>
    );
};

const ContactUsWithErrorBoundary = () => (
    <ErrorBoundary name="contact-us-page">
        <ContactUs />
    </ErrorBoundary>
);

export default ContactUsWithErrorBoundary;
