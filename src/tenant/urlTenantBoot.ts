/**
 * GUEST-196 / GUEST-219: bounded load of the chrome (brand, colours, contact) of an honoured `?tenant=<slug>`.
 *
 * When the lookup is slow or fails, the page must NEVER fall back to the host tenant's brand or listings
 * under another host's `?tenant=` link. The caller shows a neutral retry screen instead.
 *
 * GUEST-219: use a realistic 15s mobile/cold-start timeout and retry once in-place on transient (non-404)
 * errors within the same bounded timeout so slow cold boots do not strand guests on `<TenantLookupRetryScreen />`.
 */
export const URL_TENANT_LOOKUP_TIMEOUT_MS = 15_000;
export const URL_TENANT_LOOKUP_RETRY_DELAY_MS = 300;

export type UrlTenantChromeResult = 'ok' | 'not-found' | 'failed';

function isNotFoundError(err: unknown): boolean {
  // validateTenant words a 404 as: Tenant "x" not found.
  return /not found/i.test(err instanceof Error ? err.message : '');
}

export async function loadUrlTenantChrome(
  slug: string,
  validate: (slug: string) => Promise<unknown>,
  timeoutMs: number = URL_TENANT_LOOKUP_TIMEOUT_MS,
  retryDelayMs: number = URL_TENANT_LOOKUP_RETRY_DELAY_MS,
): Promise<UrlTenantChromeResult> {
  let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;

  const runWithSingleRetry = async (): Promise<UrlTenantChromeResult> => {
    try {
      await validate(slug);
      return 'ok';
    } catch (e) {
      if (isNotFoundError(e)) return 'not-found';
      if (timedOut) return 'failed';
      const boundedDelay = Math.max(0, Math.min(retryDelayMs, Math.floor(timeoutMs / 4)));
      if (boundedDelay > 0) {
        await new Promise<void>((resolve) => {
          retryTimer = setTimeout(resolve, boundedDelay);
        });
      }
      if (timedOut) return 'failed';
      try {
        await validate(slug);
        return 'ok';
      } catch (retryErr) {
        return isNotFoundError(retryErr) ? 'not-found' : 'failed';
      }
    }
  };

  try {
    return await Promise.race([
      runWithSingleRetry(),
      new Promise<'failed'>((resolve) => {
        timeoutTimer = setTimeout(() => {
          timedOut = true;
          resolve('failed');
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer);
    if (retryTimer) clearTimeout(retryTimer);
  }
}
