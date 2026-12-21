/**
 * GUEST-196: bounded load of the chrome (brand, colours, contact) of an honoured `?tenant=<slug>`.
 *
 * When the lookup is slow or fails, the page must NEVER fall back to the host tenant's brand or listings
 * under another host's `?tenant=` link. The caller shows a neutral retry screen instead.
 */
export const URL_TENANT_LOOKUP_TIMEOUT_MS = 8_000;

export type UrlTenantChromeResult = 'ok' | 'not-found' | 'failed';

export async function loadUrlTenantChrome(
  slug: string,
  validate: (slug: string) => Promise<unknown>,
  timeoutMs: number = URL_TENANT_LOOKUP_TIMEOUT_MS,
): Promise<UrlTenantChromeResult> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const result = await Promise.race([
      validate(slug).then(() => 'ok' as const),
      new Promise<'failed'>((resolve) => {
        timer = setTimeout(() => resolve('failed'), timeoutMs);
      }),
    ]);
    return result;
  } catch (e) {
    // validateTenant words a 404 as: Tenant "x" not found.
    return /not found/i.test(e instanceof Error ? e.message : '') ? 'not-found' : 'failed';
  } finally {
    if (timer) clearTimeout(timer);
  }
}
