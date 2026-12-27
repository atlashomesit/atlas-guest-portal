import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { guestAuthClient, type GuestSendOtpResponse } from '@/api/guestAuthClient';
import SEO from '@/components/SEO';
import { useGuestAuth } from '@/contexts/GuestAuthContext';
import { getTelLink, getWhatsAppLink } from '@/config/contact';
import { toast } from 'react-toastify';
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from '@/utils/serverReason';

/**
 * TASK-4017: Guest email/OTP login flow
 * Step 1: Enter email → send OTP
 * Step 2: Enter 6-digit OTP → verify and login
 *
 * TASK-7429: OTP recovery — resend with client cooldown, correlation reference, contact fallback.
 */

const RESEND_COOLDOWN_SECONDS = 30;

function toastForOtpSend(response: GuestSendOtpResponse, t: (key: string) => string): void {
  // Soft copy when the API returns a correlation id / delivery hint — do not claim absolute delivery.
  const hasRecoverySignal = Boolean(response.correlationId?.trim()) || Boolean(response.deliveryHint?.trim());
  if (hasRecoverySignal) {
    const hint = response.deliveryHint?.trim();
    toast.info(
      hint ||
        t('r5.guestLogin.otpRequested'),
    );
    return;
  }
  toast.success(response.message?.trim() || t('r5.guestLogin.otpSent'));
}

export default function GuestLoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login } = useGuestAuth();

  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [correlationId, setCorrelationId] = useState<string | null>(null);
  const [deliveryHint, setDeliveryHint] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const applySendResponse = useCallback((response: GuestSendOtpResponse) => {
    const corr = response.correlationId?.trim() || null;
    const hint = response.deliveryHint?.trim() || null;
    setCorrelationId(corr);
    setDeliveryHint(hint);
    setResendCooldown(RESEND_COOLDOWN_SECONDS);
    toastForOtpSend(response, t);
  }, []);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (!email.includes('@')) {
        setError(t('r5.guestLogin.invalidEmail'));
        return;
      }

      const response = await guestAuthClient.sendOtp(email);
      setStep('otp');
      applySendResponse(response);
    } catch (err) {
      const message = guestErrorText(err, 'Failed to send OTP. Please try again.');
      setError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (isLoading || resendCooldown > 0) return;
    setError(null);
    setIsLoading(true);
    try {
      const response = await guestAuthClient.sendOtp(email);
      applySendResponse(response);
    } catch (err) {
      const message = guestErrorText(err, 'Failed to resend OTP. Please try again.');
      setError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      if (otp.length !== 6 || !/^\d{6}$/.test(otp)) {
        setError(t('r5.guestLogin.invalidOtp'));
        return;
      }

      const response = await guestAuthClient.verifyOtp(email, otp);
      login(response.token, response.email, response.guestId);
      toast.success(t('r5.guestLogin.loginSuccess'));

      // Navigate to my bookings or home
      setTimeout(() => {
        navigate('/my-bookings', { replace: true });
      }, 500);
    } catch (err) {
      const message = guestErrorText(err, 'Failed to verify OTP. Please try again.');
      setError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const whatsappLink = getWhatsAppLink();
  const telLink = getTelLink();
  const contactHref = whatsappLink || telLink;

  return (
    <div className="min-h-[80vh] flex items-center justify-center bg-bg-page px-4 py-10 sm:py-16">
      <SEO title={t('sweep.login')} description="Sign in to view your bookings." robots="noindex, nofollow" />
      <div className="w-full max-w-md">
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8 shadow-level2">
          {/* 2-step progress indicator */}
          <div className="mb-6 flex items-center justify-center gap-2" aria-label={t('r5.guestLogin.stepOf', { step: step === 'email' ? 1 : 2 })}>
            <div className="flex items-center gap-1.5">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                  step === 'email'
                    ? 'bg-brand-primary text-white'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
                aria-hidden="true"
              >
                {step === 'otp' ? '✓' : '1'}
              </span>
              <span className={`text-xs font-medium ${step === 'email' ? 'text-text-primary' : 'text-text-muted'}`}>
                {t('checkout.email')}
              </span>
            </div>
            <span className="h-px w-8 bg-border-subtle" aria-hidden="true" />
            <div className="flex items-center gap-1.5">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                  step === 'otp'
                    ? 'bg-brand-primary text-white'
                    : 'bg-bg-muted text-text-muted'
                }`}
                aria-hidden="true"
              >
                2
              </span>
              <span className={`text-xs font-medium ${step === 'otp' ? 'text-text-primary' : 'text-text-muted'}`}>
                {t('guestLogin.verifyCodeStep')}
              </span>
            </div>
          </div>

          <div className="text-center mb-6 space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-text-primary">
              {t('guestLogin.heading')}
            </h1>
            <p className="text-sm text-text-secondary">
              {step === 'email'
                ? t('guestLogin.enterEmailPrompt')
                : t('guestLogin.enterOtpPrompt')}
            </p>
            {step === 'otp' && email && (
              <p className="max-w-full break-all text-xs font-medium text-text-primary bg-bg-muted inline-flex items-center rounded-full px-3 py-1 mt-1">
                {email}
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-red-200 border-l-4 border-l-red-600 bg-red-50 px-4 py-3 text-sm text-red-900"
            >
              {error}
            </div>
          )}

          <form onSubmit={step === 'email' ? handleSendOtp : handleVerifyOtp} className="space-y-4">
            {step === 'email' ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="guest-login-email" className="block text-sm font-medium text-text-primary">
                    {t('guestLogin.emailAddressLabel')}
                  </label>
                  <input
                    id="guest-login-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t('contactUs.emailPlaceholder')}
                    autoComplete="email"
                    disabled={isLoading}
                    aria-invalid={Boolean(error)}
                    className="w-full min-h-[44px] rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-base text-text-primary placeholder:text-text-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 focus-visible:border-brand-primary disabled:opacity-60"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[48px] rounded-xl bg-brand-primary px-4 py-3 text-sm font-semibold text-white transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isLoading ? t('guestLogin.sending') : t('guestLogin.sendOtp')}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label htmlFor="guest-login-otp" className="block text-sm font-medium text-text-primary">
                    {t('guestLogin.otpLabel')}
                  </label>
                  <input
                    id="guest-login-otp"
                    type="text"
                    inputMode="numeric"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    autoComplete="one-time-code"
                    maxLength={6}
                    disabled={isLoading}
                    aria-invalid={Boolean(error)}
                    className="w-full min-h-[52px] rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-center font-mono text-2xl tracking-[0.35em] text-text-primary placeholder:text-text-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 focus-visible:border-brand-primary disabled:opacity-60"
                    required
                  />
                </div>
                {deliveryHint && (
                  <p
                    data-testid="otp-delivery-hint"
                    role="status"
                    className="rounded-lg bg-bg-muted px-3 py-2 text-center text-xs text-text-secondary"
                  >
                    {deliveryHint}
                  </p>
                )}
                {correlationId && (
                  <p
                    data-testid="otp-correlation-id"
                    className="text-center font-mono text-xs text-text-muted"
                  >
                    {t('guestLogin.reference', { id: correlationId })}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={isLoading || otp.length !== 6}
                  className="w-full min-h-[48px] rounded-xl bg-brand-primary px-4 py-3 text-sm font-semibold text-white transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isLoading ? t('selfCheckIn.verifying') : t('guestLogin.verifyAndLogin')}
                </button>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    disabled={isLoading || resendCooldown > 0}
                    data-testid="otp-resend-button"
                    className="w-full min-h-[44px] rounded-xl border border-border-subtle bg-bg-surface px-3 py-2.5 text-sm font-semibold text-brand-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 disabled:cursor-not-allowed disabled:text-text-muted disabled:opacity-70"
                  >
                    {resendCooldown > 0
                      ? t('guestLogin.resendCodeIn', { seconds: resendCooldown })
                      : t('guestLogin.resendCode')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('email');
                      setOtp('');
                      setError(null);
                      setCorrelationId(null);
                      setDeliveryHint(null);
                      setResendCooldown(0);
                    }}
                    disabled={isLoading}
                    className="w-full min-h-[44px] rounded-xl border border-border-subtle bg-bg-surface px-3 py-2.5 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {t('guestLogin.editEmail')}
                  </button>
                </div>
                {contactHref ? (
                  <p
                    className="pt-1 text-center text-xs text-text-secondary"
                    data-testid="otp-contact-fallback"
                  >
                    {t('guestLogin.stillNothing')}{' '}
                    <a
                      href={contactHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center px-2 font-semibold text-brand-primary underline underline-offset-2 hover:opacity-80"
                    >
                      {t('guestLogin.contactUs')}
                    </a>
                  </p>
                ) : null}
              </div>
            )}
          </form>

          <p className="mt-6 border-t border-border-subtle pt-4 text-center text-xs text-text-muted">
            {t('guestLogin.noAccountNeeded')}
          </p>
        </div>
      </div>
    </div>
  );
}
