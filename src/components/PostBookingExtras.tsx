import React from 'react';
import { translate } from '@/i18n/i18n';

interface PostBookingExtrasProps {
  bookingId: number;
}

/**
 * Adding extras after booking is switched off: the public endpoint had no per-booking proof and recorded the extras as
 * paid. Guests are sent to their host. Nothing is fetched or sent from here.
 */
export const PostBookingExtras: React.FC<PostBookingExtrasProps> = () => (
  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm mt-6" data-testid="post-booking-extras">
    <h3 className="text-lg font-semibold text-slate-900 mb-1">{translate('sweep.addMealsPaidExtras')}</h3>
    <p className="text-sm text-slate-600">{translate('sweep.toAddExtrasPleaseMessageYour')}</p>
  </div>
);
