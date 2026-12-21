/**
 * GUEST-196: bounded load of the chrome (brand, colours, contact) of an honoured `?tenant=<slug>`.
 *
 * When the lookup is slow or fails, the page must NEVER fall back to the host tenant's brand or listings
 * under another host's `?tenant=` link. The caller shows a neutral retry screen instead.
 */
export const URL_TENANT_LOOKUP_TIMEOUT_MS = 8_000;

export async function loadUrlTenantChrome(
  slug: string,
  validate: (slug: string) => Promise<unknown>,
  timeoutMs: number = URL_TENANT_LOOKUP_TIMEOUT_MS,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const result = await Promise.race([
      validate(slug).then(() => true as const),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    return result;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
