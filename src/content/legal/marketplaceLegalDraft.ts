import { MARKETPLACE_BRAND_BASELINE } from "../../tenant/displayBrand";
import type { PolicySection } from "./policies";
import { privacyMetadata, type PrivacySection } from "./privacy";
import type { TermsSection } from "./terms";

/**
 * GUEST-204 (Change #2): Draft marketplace Terms of Service, Refund/Cancellation Policies,
 * and Privacy Notice for `atlastays.com`.
 *
 * Gated behind the single default-off flag `MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled` in
 * `src/config/marketplaceLegal.ts`. Nothing here is shown on `atlastays.com` (and it is
 * never shown on any host's own website or stay-link context) until the founder has read
 * the wording, confirmed the money route, and flipped the flag.
 */

// eslint-disable-next-line atlas-brand/no-atlas-string-leak -- GUEST-204: atlastays.com marketplace-only draft legal text; gated by isMarketplaceSite() && isMarketplaceLegalDraftEnabled() and never shown on host sites
const MARKETPLACE_SUPPORT_EMAIL = "support@atlastays.com";
const MARKETPLACE_PRIVACY_EMAIL = privacyMetadata.grievanceOfficer.email;

export const marketplaceTermsMetadata = {
  lastUpdated: "Draft — pending founder review and money-route confirmation",
};

export const marketplaceTermsSections: TermsSection[] = [
  {
    id: "marketplace-role-seller",
    title: "Who Sells the Stay (Marketplace Role & Independent Hosts)",
    summary:
      `${MARKETPLACE_BRAND_BASELINE} operates the online marketplace; each listed property is sold and operated by the independent host named on the listing.`,
    body: [
      `${MARKETPLACE_BRAND_BASELINE} (atlastays.com) is an online accommodation marketplace that connects guests with independent property hosts across India.`,
      "Each listed stay is owned, managed, and sold by the independent host whose business name, address, GST registration status (where applicable), and contact details appear in the Seller Details section of the listing page.",
      `Your accommodation contract for the stay is with that named host, not with ${MARKETPLACE_BRAND_BASELINE} or any other host listed on the marketplace.`,
    ],
  },
  {
    id: "booking-payments",
    title: "Booking, Pricing & Who Holds the Money",
    summary:
      "How checkout payments are collected and held until 24 hours after scheduled checkout, and when a host collects directly.",
    body: [
      "Listings on atlastays.com clearly state at checkout whether you pay online on atlastays.com, pay the host directly, or message the host to arrange booking.",
      "For host-direct listings, your payment goes straight to the host's own payment account. For inquiry-only listings, no online payment is taken on atlastays.com.",
      "For marketplace-settled bookings (where active for a host), your payment is collected on the host's behalf and held until 24 hours after the booked checkout time before the host's share is released. [DRAFT — PENDING FOUNDER CONFIRMATION OF MONEY ROUTE: specify whether held funds sit with the licensed payment partner (e.g., Razorpay Route / Cashfree Easy Split) or an approved marketplace settlement account before enabling.]",
      "The checkout total displayed before you pay includes applicable stay taxes where required; no hidden tax is added on top of the displayed price. Tax invoices are issued by the GST-registered host or, where Section 9(5) of the CGST Act applies to an unregistered host below the statutory threshold, by the marketplace operator.",
      "We reserve the right to correct clear pricing errors prior to confirming a booking.",
    ],
  },
  {
    id: "cancellations-refunds",
    title: "Cancellations, Refunds & Host Cancellations",
    summary:
      "Listing-specific cancellation terms govern guest cancellations; eligible refunds return to the original payment method, and host cancellations are refunded in full.",
    body: [
      "The cancellation policy that applies to your stay is the one shown on the listing for the rate you select, and repeated on your booking confirmation. Each rate can differ, and some rates are non-refundable.",
      "Where a refund is due, it is returned to your original payment method within standard banking timelines (typically initiated within 24 hours of approval and credited within 7 to 10 business days, depending on your bank or card issuer). Eligible refunds are never silently converted to non-cash vouchers.",
      "[DRAFT — PENDING FOUNDER CONFIRMATION OF MONEY ROUTE: for marketplace-settled bookings, Atlastays initiates eligible refunds back to the original payment method; for host-direct bookings, the host approves and processes the refund through their payment provider.]",
      "If a host cancels a confirmed booking, you are entitled to a full refund of the amount paid for that stay.",
      "No-shows and early departures are generally non-refundable once the stay start date has begun, unless required by law or resolved otherwise in a dispute review.",
    ],
  },
  {
    id: "marketplace-complaints-grievance",
    title: "Complaints, Payout Holds & Grievance Redressal",
    summary:
      "Every marketplace complaint receives a trackable ticket number, human review, and a payout hold if raised before host release.",
    body: [
      `You can file a complaint about a booking, listing mismatch, refund, or marketplace issue on the Contact page (/contact), which issues a trackable ticket reference, or by emailing Customer Care at ${MARKETPLACE_SUPPORT_EMAIL}.`,
      "In line with India's Consumer Protection (E-Commerce) Rules, we acknowledge complaints within 48 hours and work to resolve them within one month. Details of the named Complaints / Grievance Officer and registered office appear in the site footer and Contact page once published.",
      `If you log a complaint, refund request, or bank dispute before a host's post-checkout payout is released, the payout for that stay is placed on hold until a human member of the ${MARKETPLACE_BRAND_BASELINE} team reviews both sides and decides the outcome.`,
    ],
  },
  {
    id: "checkin-checkout",
    title: "Check-in, Check-out & Access",
    summary:
      "Standard check-in and check-out times are set per listing; government-issued photo ID is required by Indian hospitality regulations.",
    body: [
      "Check-in and check-out times are set by the host for each property and shown on your listing and confirmation. Early check-in or late check-out requires prior approval from the host and may carry an extra charge.",
      "Government-issued photo ID is required for every adult guest. Foreign nationals must present a valid passport and visa for statutory Form C / local registration.",
      "Access instructions or keys are shared by the host once booking requirements and ID verification are complete.",
    ],
  },
  {
    id: "guests-visitors",
    title: "Guests, Visitors & Conduct",
    summary:
      "Only registered guests may stay overnight; visitors must follow the host's house rules and local building regulations.",
    body: [
      "Your booking covers only the guest count and registered guests declared at reservation. Unregistered overnight guests are not permitted without the host's written approval.",
      "Day visitors, events, or commercial shoots require prior written consent from the host and must comply with local building rules.",
    ],
  },
  {
    id: "house-rules-care",
    title: "House Rules & Care of Property",
    summary:
      "Guests agree to follow each listing's house rules and care for the host's property responsibly.",
    bullets: [
      "Follow the smoking, pet, and quiet-hours rules published on the listing page.",
      "Treat furniture, appliances, linens, and shared community spaces with care; do not tamper with safety devices.",
      "Dispose of waste responsibly and report accidental damage or malfunctions promptly to the host.",
    ],
  },
  {
    id: "amenities-safety",
    title: "Amenities, Safety & Maintenance",
    summary:
      "Amenities are provided and maintained by the host; follow posted safety instructions and report issues promptly.",
    body: [
      "Amenity availability varies by property and may occasionally be paused by the host or building association for safety or maintenance.",
      "Follow all posted safety instructions and supervise children around pools, water features, balconies, and lifts.",
      `If a material amenity promised on the listing is unavailable during your stay, notify the host immediately and log a ticket with ${MARKETPLACE_BRAND_BASELINE} before checkout so we can review it.`,
    ],
  },
  {
    id: "damages-liability",
    title: "Damages, Deposits & Liability",
    summary:
      "Guests are responsible for avoidable damage; each independent host is responsible for the stay they sell.",
    body: [
      "Hosts may request reasonable repair, replacement, or deep-cleaning costs for avoidable damage, missing items, or serious house-rule violations, supported by itemised evidence.",
      "Where a refundable security deposit is disclosed prior to booking, deductions must be itemised and any remaining balance returned promptly.",
      `As a marketplace intermediary, ${MARKETPLACE_BRAND_BASELINE} is not liable for personal belongings left at a property or for acts of independent hosts beyond what applicable Indian law requires.`,
    ],
  },
  {
    id: "force-majeure-disputes",
    title: "Force Majeure & Governing Law",
    summary:
      "Service interruptions outside reasonable control are excused; these marketplace Terms are governed by the laws of India.",
    body: [
      `Neither ${MARKETPLACE_BRAND_BASELINE} nor the host is liable for interruptions caused by events beyond reasonable control (natural disasters, government orders, utility failures).`,
      "These marketplace Terms are governed by the laws of India, without prejudice to statutory consumer rights available to guests in India.",
    ],
  },
];

export const marketplacePaymentDataSharingNote =
  `You agree to share booking and payment details with ${MARKETPLACE_BRAND_BASELINE}, the independent host fulfilling your stay, and the applicable payment partner, in line with Indian law and the Privacy Notice.`;

export const marketplacePolicyMetadata = {
  effectiveDate: "Draft — pending founder review and money-route confirmation",
};

export const marketplacePolicySections: PolicySection[] = [
  {
    id: "cancellation-refunds",
    title: "Cancellation & Refunds",
    summary:
      "Your listing's rate cancellation policy decides refund eligibility; eligible refunds return to your original payment method, and host cancellations are refunded in full.",
    details: [
      "The cancellation policy shown on the listing for your chosen rate (and repeated on your booking confirmation) governs whether a cancellation qualifies for a full, partial, or no refund. Some rates are non-refundable.",
      "Eligible refunds are returned to the original payment method (typically initiated within 24 hours of approval and credited within 7 to 10 business days, depending on your bank or card issuer).",
      "[DRAFT — PENDING FOUNDER CONFIRMATION OF MONEY ROUTE: for marketplace-settled bookings, Atlastays initiates eligible refunds back to your original payment method; for host-direct bookings, your host approves and processes the refund through their payment provider.]",
      "If a host cancels a confirmed stay, you receive a full refund of the amount paid.",
      "No-shows and early departures are generally non-refundable once the stay start date begins, unless required by law or decided in a complaint review.",
    ],
    termsRefs: ["cancellations-refunds", "booking-payments"],
  },
  {
    id: "marketplace-payments-holding",
    title: "Who Sells the Stay & Who Holds the Money",
    summary:
      "Each home is sold by its independent host; marketplace-collected payments are held until 24 hours after scheduled checkout.",
    details: [
      `${MARKETPLACE_BRAND_BASELINE} operates the booking marketplace; the independent host named in the listing's Seller Details section is the seller of your stay.`,
      "Where a listing takes host-direct payment, your payment goes directly to that host's payment account. Where a listing shows Message the host, no online payment is taken on atlastays.com.",
      "Where a listing uses marketplace settlement, your payment is held until 24 hours after the booked checkout time before the host's share is released. [DRAFT — PENDING FOUNDER CONFIRMATION OF MONEY ROUTE: specify the confirmed licensed payment partner or approved settlement holder before enabling.]",
      "If you raise a complaint, refund request, or payment dispute before payout release, the host's payout is held while our team reviews the case.",
    ],
    termsRefs: ["marketplace-role-seller", "booking-payments", "marketplace-complaints-grievance"],
  },
  {
    id: "marketplace-complaints",
    title: "Complaints & Grievance Redressal",
    summary:
      "File a complaint on the Contact page for a trackable ticket number; complaints are acknowledged within 48 hours and resolved within one month.",
    details: [
      `Use the Contact page (/contact) to log a marketplace complaint and receive a ticket reference, or email ${MARKETPLACE_SUPPORT_EMAIL}.`,
      "Complaints are acknowledged within 48 hours and resolved within one month in line with the Consumer Protection (E-Commerce) Rules.",
      "Any open complaint or refund request raised before payout release holds the host's payout until a human member of our team completes review.",
    ],
    termsRefs: ["marketplace-complaints-grievance"],
  },
  {
    id: "reschedules",
    title: "Reschedules & Date Changes",
    summary:
      "Date changes depend on the host and the listing's policy shown at booking, subject to availability for the revised dates.",
    details: [
      "Date changes depend on the host and the listing's policy shown at booking (as agreed with your host and the listing's policy).",
      "You can request a date change from your booking page or by contacting your host; changes are subject to availability for the requested dates.",
      "Where the revised dates carry a higher nightly tariff, any rate difference applies as agreed with your host and the listing's policy.",
    ],
    termsRefs: ["cancellations-refunds", "booking-payments"],
  },
  {
    id: "checkin-checkout",
    title: "Check-in & Check-out",
    summary:
      "Check-in and check-out windows are set by each host; government photo ID is required for every adult guest.",
    details: [
      "Standard check-in and check-out times are shown on each listing and booking confirmation.",
      "Early check-in or late check-out depends on host approval and availability, and may incur an additional fee.",
      "Access codes or keys are shared by the host after booking confirmation and statutory ID verification.",
    ],
    termsRefs: ["checkin-checkout"],
  },
  {
    id: "guests-visitors",
    title: "Guests, Extra Guests & Visitors",
    summary:
      "Only registered guests declared at booking may stay overnight; additional guests or visitors require host approval.",
    details: [
      "Registered guests are those declared at booking. Unregistered overnight stays are not permitted without the host's written approval.",
      "Extra guests and daytime visitors are subject to host approval, listed extra-guest charges, and building security rules.",
      "Government photo ID is required for every adult guest.",
    ],
    termsRefs: ["guests-visitors", "checkin-checkout"],
  },
  {
    id: "house-rules-care",
    title: "House Rules & Community Etiquette",
    summary:
      "Respect the host's house rules, quiet hours, and neighbouring residents throughout your stay.",
    details: [
      "Follow the quiet hours, smoking rules, and party restrictions stated on the listing.",
      "Commercial activity, illegal substances, and tampering with safety equipment are prohibited.",
    ],
    termsRefs: ["house-rules-care"],
  },
  {
    id: "amenities",
    title: "Amenity Usage",
    summary:
      "Amenities are managed by each property host and may vary by listing or building rules.",
    details: [
      "Follow posted safety instructions and reasonable usage limits for amenities such as pools, lifts, parking, or entertainment equipment.",
      "Report any malfunction promptly to the host; if an advertised essential amenity is unavailable, log a support ticket before checkout.",
    ],
    termsRefs: ["amenities-safety", "house-rules-care"],
  },
  {
    id: "damages-deposits",
    title: "Damages, Deposits & Incidentals",
    summary:
      "Avoidable damage, missing items, or excessive cleaning may be billed by the host with itemised proof.",
    details: [
      "Normal wear and tear is expected; avoidable damage or missing items may be charged at reasonable repair or replacement cost.",
      "Where a security deposit was disclosed at booking, any deduction must be itemised and the balance returned promptly.",
    ],
    termsRefs: ["damages-liability"],
  },
  {
    id: "compliance-liability",
    title: "Compliance, Safety & Liability",
    summary:
      `Follow property safety instructions and Indian law; each host is the seller responsible for the stay, and ${MARKETPLACE_BRAND_BASELINE} operates the marketplace platform.`,
    details: [
      "Guests must follow building safety rules, emergency procedures, and applicable Indian laws.",
      `Each independent host is responsible for operating their listed stay safely and accurately; ${MARKETPLACE_BRAND_BASELINE} is not liable for personal belongings unless required by law.`,
    ],
    termsRefs: ["marketplace-role-seller", "force-majeure-disputes", "damages-liability"],
  },
];

export const marketplacePrivacyMetadata = {
  title: `Privacy Notice | ${MARKETPLACE_BRAND_BASELINE}`,
  effectiveDate: "Draft — pending founder review and money-route confirmation",
  dataFiduciary: MARKETPLACE_BRAND_BASELINE,
};

export const marketplacePrivacySections: PrivacySection[] = [
  {
    id: "about-this-notice",
    title: "About this marketplace privacy notice",
    summary:
      `${MARKETPLACE_BRAND_BASELINE} is the Data Fiduciary for atlastays.com marketplace operations under India's DPDP Act, 2023; when you book a stay, the independent host selling that stay is an independent Data Fiduciary for stay fulfilment.`,
    details: [
      "This notice is provided under Section 5 of the Digital Personal Data Protection Act, 2023 (DPDP Act) and Rule 3 of the DPDP Rules, 2025.",
      `${MARKETPLACE_BRAND_BASELINE} processes personal data to operate the atlastays.com discovery, search, checkout, payment coordination, customer support, and complaint-resolution platform.`,
      "When you book or inquire about a listed property, the independent host named in the listing's Seller Details receives your booking and contact details to fulfil your stay, verify statutory guest ID, and manage check-in as an independent Data Fiduciary.",
      "If any other document conflicts with this notice regarding your personal data, your statutory rights under the DPDP Act prevail.",
    ],
  },
  {
    id: "personal-data-we-collect",
    title: "Personal data we collect (itemised)",
    summary:
      "We collect only the personal data required to search, book, process payments, resolve complaints, and comply with Indian law.",
    details: [
      "Identity: full name, date of birth (where required for ID verification), and government-issued photo ID (Aadhaar, passport, driving licence, or voter ID) where collected for hospitality compliance.",
      "Contact: phone number, WhatsApp number, email address, and postal address where needed for booking or invoicing.",
      "Booking: check-in and check-out dates, selected listing and host, guest count, declared guest names, and special requests.",
      "Payment: payment method, transaction reference, amount, and masked card/UPI details (full payment credentials are handled directly by the RBI-regulated payment partner and never stored by us).",
      "Complaints & communications: messages, support requests, and complaint ticket details you submit to atlastays.com customer care.",
      "Messages you send to a host on WhatsApp: when a guest messages a host's WhatsApp number, the message is stored in that host's Atlas inbox so the host can read and answer it. These messages are kept for now; no deletion period is set.",
      "Device & usage: IP address, browser/device metadata, and security logs to prevent fraud and keep the marketplace reliable.",
    ],
  },
  {
    id: "purposes-of-processing",
    title: "Why we process your personal data",
    summary:
      "Every processing purpose is tied to a lawful basis under Section 6 (consent) or Section 7 (legitimate uses) of the DPDP Act.",
    details: [
      "Create, confirm, and manage marketplace bookings and pass booking details to the independent host selling your stay — lawful basis: performance of a service you requested (Section 7(a)).",
      "Coordinate payments, post-checkout host settlements, refunds, and chargeback/dispute handling — lawful basis: performance of service (Section 7(a)).",
      "Receive, track, and resolve guest complaints and grievance tickets — lawful basis: performance of service and statutory e-commerce compliance (Section 7(a), 7(b)).",
      "Comply with Indian tax (GST, TDS/TCS), hospitality, and anti-fraud laws — lawful basis: compliance with law (Section 7(b)).",
      "Send transactional booking, refund, and complaint updates on WhatsApp, SMS, or email — lawful basis: performance of service (Section 7(a)).",
      "Send promotional or marketing messages only when you give explicit consent (Section 6), with opt-out anytime at /communication-preferences.",
    ],
  },
  {
    id: "sharing-and-processors",
    title: "Who we share your personal data with",
    summary:
      "Booking data is shared with the independent host you book with, our contracted infrastructure/payment processors, and authorities when required by law.",
    details: [
      "Independent property hosts (Sellers): the host named on the listing you book or inquire about receives the booking, contact, and check-in details required to deliver your stay.",
      "Payment partners: RBI-regulated payment aggregators (Razorpay Software Private Limited and/or [DRAFT — PENDING FOUNDER CONFIRMATION OF ACTIVE PAYMENT PARTNER(S)]) to process payments, settlements, and refunds.",
      "Microsoft Azure (Central India region) — cloud infrastructure and database hosting.",
      "Cloudflare, Inc. — content delivery, edge routing, and DDoS protection.",
      "Messaging providers — transactional WhatsApp, SMS, and email delivery.",
      "Government authorities, tax authorities, courts, and regulators — when disclosure is required by Indian law.",
      "We do not sell your personal data.",
    ],
  },
  {
    id: "cross-border-transfer",
    title: "Transfer of personal data outside India",
    summary:
      "Primary booking and account data is stored in India (Microsoft Azure Central India); edge security providers may process request metadata globally under contractual safeguards.",
    details: [
      "Primary database: Microsoft Azure SQL, Central India region (Pune).",
      `Cloudflare operates a global edge network and may process request metadata outside India under contractual data-protection terms with ${MARKETPLACE_BRAND_BASELINE}.`,
      "We do not transfer personal data to any country restricted under Section 16 of the DPDP Act.",
    ],
  },
  {
    id: "retention",
    title: "How long we keep your personal data",
    summary:
      "Personal data is retained only as long as needed for booking fulfilment, complaint resolution, or Indian statutory record-keeping.",
    details: [
      "Booking, payment, settlement, and tax invoice records: 8 years from the end of the financial year, per the Income-tax Act and CGST Act.",
      "Complaint and grievance tickets: retained for statutory audit and dispute-resolution periods.",
      "Communication logs (WhatsApp / SMS / email): 2 years, then archived in aggregate form.",
      "Messages a guest sends to a host's WhatsApp number are stored in that host's Atlas inbox and are kept for now; no deletion period is set.",
      "When you exercise your right to erasure (Section 12), we remove identifying fields from active systems and keep only what Indian law requires.",
    ],
  },
  {
    id: "your-rights",
    title: "Your rights as a Data Principal",
    summary:
      `Under the DPDP Act, you can request access, correction, erasure, nomination, or consent withdrawal by writing to ${MARKETPLACE_PRIVACY_EMAIL} or using the privacy form below.`,
    details: [
      "Right to access (Section 11): request a summary of the personal data we hold and how it is processed.",
      "Right to correction (Section 12): ask us to correct inaccurate or incomplete personal data.",
      "Right to erasure (Section 12): ask us to delete your personal data unless Indian law requires retention.",
      "Right to grievance redressal (Section 13): raise a data-protection complaint with our Grievance Officer.",
      "Right to nominate (Section 14): nominate another person to exercise your rights in the event of death or incapacity.",
      "Right to withdraw consent (Section 6(4)): change cookie or marketing choices at any time without blocking public browsing.",
    ],
  },
  {
    id: "grievance-redressal",
    title: "Grievance Officer and how to complain",
    summary:
      "Contact our Grievance Officer for personal-data complaints, or use /contact for booking and marketplace service complaints.",
    details: [
      `Data-protection requests and grievances: ${MARKETPLACE_PRIVACY_EMAIL} (or submit the grievance form on this page to receive a ticket reference).`,
      `Booking, refund, and marketplace service complaints: submit on /contact for a ticket reference or email ${MARKETPLACE_SUPPORT_EMAIL}.`,
      "Published legal entity name, registered office address, and named Complaints / Grievance Officer details appear in the site footer and Contact page once confirmed.",
      "If you are not satisfied with our data-protection grievance response, you may complain to the Data Protection Board of India (https://www.meity.gov.in/data-protection-framework).",
    ],
  },
  {
    id: "cookies",
    title: "Cookies and similar technologies",
    summary:
      "Non-essential cookies run only after your consent; strictly necessary cookies keep booking and security flows working.",
    details: [
      "Strictly necessary cookies keep your session, checkout state, and security protections active and do not require consent.",
      "Analytics cookies load only after you accept non-essential cookies and can be reset anytime on this page or from the footer.",
    ],
  },
  {
    id: "children",
    title: "Children's personal data",
    summary:
      "Bookings on atlastays.com must be made by adults (18+); we do not knowingly profile or track children.",
    details: [
      "Child guest details are collected only as part of an adult's booking record with parental/guardian consent.",
      "We do not track, profile, or target advertising to children, in compliance with Section 9 of the DPDP Act.",
    ],
  },
  {
    id: "changes",
    title: "Changes to this notice",
    summary:
      "Material updates to how atlastays.com processes personal data will be published with a new effective date and fresh consent where required.",
    details: [
      "This notice is versioned by its effective date at the top of the page.",
    ],
  },
];
