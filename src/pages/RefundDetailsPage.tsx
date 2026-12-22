import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import { buildApiUrl } from '@/api/client';

type State = 'loading' | 'form' | 'done' | 'gone';

/** PAY-085: the guest tells the host where to send a refund. The host pays from their own bank. */
export default function RefundDetailsPage() {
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
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(data?.message ?? 'Could not save. Please try again.');
    } catch {
      setError('Could not save. Please try again.');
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
      <h1 className="text-xl font-bold text-text-primary">Where should your refund go?</h1>
      {state === 'loading' && <p className="mt-3 text-sm text-text-muted">Loading…</p>}
      {state === 'gone' && <p className="mt-3 text-sm">This link has expired or is not valid. Ask your host for a new one.</p>}
      {state === 'done' && (
        <p className="mt-3 text-sm" data-testid="refund-done">
          Thank you. Your host has your details and will pay the refund from their own bank.
        </p>
      )}
      {state === 'form' && (
        <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-3">
          <p className="text-sm text-text-secondary">
            {hostName || 'Your host'} will pay you from their own bank. Your details are stored encrypted and deleted after
            30 days. We never ask for a PIN, password or OTP.
          </p>
          {useBank ? (
            <>
              {field('accountName', 'Name on the account')}
              {field('accountNumber', 'Account number')}
              {field('ifsc', 'IFSC code')}
            </>
          ) : (
            field('upiId', 'Your UPI ID')
          )}
          <button type="button" onClick={() => setUseBank((v) => !v)} className="min-h-[44px] text-sm font-semibold underline">
            {useBank ? 'Use a UPI ID instead' : 'Use a bank account instead'}
          </button>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            data-testid="refund-submit"
            className="min-h-[44px] w-full rounded-xl bg-black px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            Send to my host
          </button>
        </form>
      )}
    </main>
  );
}
