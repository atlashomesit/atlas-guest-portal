import React from 'react';

interface PostBookingExtrasProps {
  bookingId: number;
  apiBaseUrl?: string;
}

/**
 * Adding extras after booking is switched off: the public endpoint had no per-booking proof and recorded the extras as
 * paid. Guests are sent to their host. Nothing is fetched or sent from here.
 */
export const PostBookingExtras: React.FC<PostBookingExtrasProps> = () => (
  <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm" data-testid="post-booking-extras">
    <h3 className="text-lg font-semibold text-gray-900">Add Extras & Meals Before Arrival</h3>
    <p className="mt-2 text-sm text-gray-700">To add extras, please message your host.</p>
  </div>
);

export default PostBookingExtras;
