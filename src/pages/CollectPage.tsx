import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SEO from '../components/SEO';
import { getCollect, type CollectPageSummary } from '../api/collect';
import { CollectCheckout, CollectHostHeader, formatInr } from '../components/collect/CollectCheckout';
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from '@/utils/serverReason';

const input = 'mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-base';

/** PAY-100: a host's own payment page. The guest picks an amount the host set; they can never type one. */
export default function CollectPage() {
  const { t } = useTranslation();
  const { slug = '' } = useParams<{ slug: string }>();
  const [page, setPage] = useState<CollectPageSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [tier, setTier] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getCollect<CollectPageSummary>('collect', slug)
      .then((p) => live && setPage(p))
      .catch((e: unknown) => live && setLoadError(guestErrorText(e, t('payLink.loadErrorFallback'))));
    return () => { live = false; };
  }, [slug]);

  const orderBody = () => {
    if (name.trim().length < 2) {
      setFormError(t('sweep.enterYourName'));
      return null;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      setFormError(t('sweep.enterADigitMobileNumber'));
      return null;
    }
    setFormError(null);
    return { name: name.trim(), phone: phone.trim(), email: email.trim() || null, amountIndex: tier };
  };

  return (
    <main className="mx-auto max-w-lg px-4 py-8" data-testid="collect-page">
      <SEO title={t('bookingSteps.payment')} description="Pay your host securely." robots="noindex, nofollow" />
      {!page && !loadError && <p className="text-stone-600">{t('reviewSubmit.loading')}</p>}
      {loadError && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800" role="alert">{loadError}</p>}
      {page && (
        <>
          <CollectHostHeader host={page} title={page.title} />
          {page.propertyName && <p className="mb-2 text-sm text-stone-600">{page.propertyName}</p>}
          {page.description && <p className="mb-4 whitespace-pre-line break-words text-stone-700">{page.description}</p>}
          {page.amounts.length > 1 ? (
            <fieldset className="mb-4 space-y-2">
              <legend className="mb-1 text-sm font-medium">{t('giftCertificates.chooseAmount')}</legend>
              {page.amounts.map((a, i) => (
                <label key={i} className="flex items-center justify-between gap-3 rounded-lg border border-stone-300 p-3">
                  <span className="flex items-center gap-2">
                    <input type="radio" name="tier" checked={tier === i} onChange={() => setTier(i)} />
                    {a.label}
                  </span>
                  <span className="font-semibold">{formatInr(a.amountInr)}</span>
                </label>
              ))}
            </fieldset>
          ) : page.amounts.length === 1 ? (
            <p className="mb-4 text-2xl font-semibold">{formatInr(page.amounts[0].amountInr)}</p>
          ) : (
            <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status" data-testid="collect-no-amounts">
              {t('sweep.noPaymentAmountIsConfiguredFor')}
            </p>
          )}
          {page.amounts.length > 0 && (
            <>
              <div className="mb-4 space-y-3">
                <label className="block text-sm font-medium">{t('quickPay.yourNamePlaceholder')}
                  <input className={input} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                </label>
                <label className="block text-sm font-medium">{t('sweep.mobileNumber')}
                  <input className={input} value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" />
                </label>
                <label className="block text-sm font-medium">{t('sweep.emailForTheReceiptOptional')}
                  <input className={input} value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" />
                </label>
              </div>
              {formError && <p className="mb-3 text-sm text-red-700" role="alert">{formError}</p>}
              <CollectCheckout
                kind="collect"
                id={slug}
                host={page}
                amountInr={page.amounts[tier]?.amountInr ?? 0}
                description={page.title}
                orderBody={orderBody}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}
