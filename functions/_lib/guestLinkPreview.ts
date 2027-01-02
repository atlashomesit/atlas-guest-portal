/**
 * TASK-10300033: the addresses our guest messages send. On atlastays.com their title and link preview must say nothing about
 * the marketplace: the guest may have booked on Booking.com or Airbnb, and a chat app shows the preview before the page loads.
 */
export const GUEST_LINK_TITLE = "Your booking";
export const GUEST_LINK_DESCRIPTION = "The details of your stay.";

export function isGuestLinkPath(pathname: string): boolean {
  return (
    /^\/(?:booking|check-in|checkin|house-rules|your-booking|pay|trip-summary|stay-extension|guide)\/[^/]+/.test(pathname) ||
    /^\/(?:pre-arrival|your-booking|find-booking|stay-extension)\/?$/.test(pathname)
  );
}
