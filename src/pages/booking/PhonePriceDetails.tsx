import React from 'react';
import { createPortal } from 'react-dom';

export const PHONE_QUERY = '(max-width: 639px)';

/**
 * The checkout price breakdown lives in the side column, which is hidden on phones. With a `slot`
 * the SAME rows (same elements, same data) move into it as a closed disclosure; without one they
 * stay where they are, so wider screens are unchanged.
 */
export default function PhonePriceDetails({
  slot,
  heading,
  total,
  children,
}: {
  slot: HTMLElement | null;
  heading: string;
  total: string;
  children: React.ReactNode;
}) {
  if (!slot) return <>{children}</>;
  return createPortal(
    <details className="gd-price-details" data-testid="gd-price-details">
      <summary>
        <span>{heading}</span>
        <b>{total}</b>
      </summary>
      {children}
    </details>,
    slot,
  );
}
