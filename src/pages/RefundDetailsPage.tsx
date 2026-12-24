import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { buildApiUrl } from '@/api/client';
import { useTranslation } from '@/i18n';

type State = 'loading' | 'form' | 'done' | 'gone';

/** PAY-085: the guest tells the host where to send a refund. The host pays from their own bank. */
export default function RefundDetailsPage() {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<State>('loading');
  const [hostName, setHostName] = useState('');
  const [useBank, setUseBank] = useState(false);
  const [form, setForm] = useState({ upiId: '', accountName: '', accountNumber: '', ifsc: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const url = buildApiUrl(`/api/public/refund-details/${encodeURIComponent(token ?? '')}`);

  useEffect(() => {
    fetch(url)
      .then(async (res) => {
        if (!res.ok) return setState('gone');
        const data = (await res.json()) as { hostName?: string; submitted?: boolean };
        setHostName(data.hostName ?? '');
        setState(data.submitted ? 'done' : 'form');
      })
      .catch(() => setState('gone'));
  }, [url]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = useBank
        ? { accountName: form.accountName, accountNumber: form.accountNumber, ifsc: form.ifsc }
        : { upiId: form.upiId };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) return setState('done');
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(
        data?.error === 'INVALID_DETAILS' ? 'refundDetails.invalid'
          : data?.error === 'LINK_USED' ? 'refundDetails.linkUsed'
            : 'refundDetails.saveError',
      );
    } catch {
      setError('refundDetails.saveError');
    } finally {
      setBusy(false);
    }
  };

  const field = (name: keyof typeof form, label: string) => (
    <label className="block text-sm font-medium text-text-primary">
      {label}
      <input
        required
        autoComplete="off"
        value={form[name]}
        onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
        data-testid={`refund-${name}`}
        className="mt-1 min-h-[44px] w-full rounded-lg border border-border-subtle bg-bg-surface px-3 text-base"
      />
    </label>
  );

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <h1 className="text-xl font-bold text-text-primary">{t('refundDetails.title')}</h1>
      {state === 'loading' && <p className="mt-3 text-sm text-text-muted">{t('refundDetails.loading')}</p>}
      {state === 'gone' && <p className="mt-3 text-sm">{t('refundDetails.gone')}</p>}
      {state === 'done' && (
        <p className="mt-3 text-sm" data-testid="refund-done">
          {t('refundDetails.done')}
        </p>
      )}
      {state === 'form' && (
        <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-3">
          <p className="text-sm text-text-secondary">
            {t('refundDetails.intro', { host: hostName || t('refundDetails.yourHost') })}
          </p>
          {useBank ? (
            <>
              {field('accountName', t('refundDetails.accountName'))}
              {field('accountNumber', t('refundDetails.accountNumber'))}
              {field('ifsc', t('refundDetails.ifsc'))}
            </>
          ) : (
            field('upiId', t('refundDetails.upiId'))
          )}
          <button type="button" onClick={() => setUseBank((v) => !v)} className="min-h-[44px] text-sm font-semibold underline">
            {useBank ? t('refundDetails.useUpi') : t('refundDetails.useBank')}
          </button>
          {error && <p role="alert" className="text-sm text-red-700">{t(error)}</p>}
          <button
            type="submit"
            disabled={busy}
            data-testid="refund-submit"
            className="min-h-[44px] w-full rounded-xl bg-black px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {t('refundDetails.send')}
          </button>
        </form>
      )}
    </main>
  );
}
