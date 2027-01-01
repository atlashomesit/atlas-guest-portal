import { useEffect, useState } from 'react';

export const PHONE_QUERY = '(max-width: 639px)';

/** True below the `sm` breakpoint. False where matchMedia does not exist. */
export function useIsPhone(): boolean {
  const [isPhone, setIsPhone] = useState(() => window.matchMedia?.(PHONE_QUERY)?.matches ?? false);
  useEffect(() => {
    const mql = window.matchMedia?.(PHONE_QUERY);
    const onChange = () => setIsPhone(Boolean(mql?.matches));
    mql?.addEventListener?.('change', onChange);
    return () => mql?.removeEventListener?.('change', onChange);
  }, []);
  return isPhone;
}
