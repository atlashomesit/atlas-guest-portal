import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ArrivalPhotoGuideCard from '@/components/booking/ArrivalPhotoGuideCard';
import InstantRescheduleCard from '@/components/booking/InstantRescheduleCard';
import SelfCheckInArrivalLogistics from '@/components/booking/SelfCheckInArrivalLogistics';
import PhotoTourSection from '@/components/property/PhotoTourSection';
import ReviewSubcategoryBars from '@/components/property/ReviewSubcategoryBars';
import AmenityFilterPills from '@/components/marketplace/AmenityFilterPills';
import { submitQuoteLead } from '@/components/inquiries/GuestGroupAndQuoteForms';

describe('Stage 3 Wave 2 Guest Portal Bundle (GUEST-113..117, MKT-082..086)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('GUEST-113: ArrivalPhotoGuideCard hides when locked and renders numbered steps when revealed', () => {
    const photos = [
      { caption: 'Main gate entrance', photoUrl: 'https://example.com/gate.jpg' },
      { caption: 'Lockbox next to door', photoUrl: 'https://example.com/lockbox.jpg' },
    ];

    const { rerender } = render(<ArrivalPhotoGuideCard photos={photos} canReveal={false} />);
    expect(screen.queryByTestId('arrival-photo-guide-card')).toBeNull();

    rerender(<ArrivalPhotoGuideCard photos={photos} canReveal={true} />);
    expect(screen.getByTestId('arrival-photo-guide-card')).toBeTruthy();
    expect(screen.getByTestId('arrival-photo-caption').textContent).toContain('Main gate entrance');

    fireEvent.click(screen.getByTestId('arrival-photo-next'));
    expect(screen.getByTestId('arrival-photo-caption').textContent).toContain('Lockbox next to door');
  });

  it('GUEST-114: submitQuoteLead calls /api/public/quotes/send when dates are provided', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    const res = await submitQuoteLead({
      listingId: 42,
      guestName: 'Asha',
      phone: '9876543210',
      email: 'asha@example.com',
      checkIn: '2026-12-20',
      checkOut: '2026-12-22',
    });

    expect(res.ok).toBe(true);
    expect(res.message).toContain('saved quote link');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/public/quotes/send');
  });

  it('GUEST-115 & GUEST-116: SelfCheckInArrivalLogistics submits vehicle/parking and flight/pickup fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    render(<SelfCheckInArrivalLogistics bookingId={101} token="tok123" />);
    fireEvent.change(screen.getByTestId('parking-need-select'), { target: { value: 'ev_charging' } });
    fireEvent.change(screen.getByTestId('vehicle-registration-input'), { target: { value: 'ka01ab1234' } });
    fireEvent.change(screen.getByTestId('arrival-transit-number-input'), { target: { value: '6E 2145' } });
    fireEvent.click(screen.getByTestId('pickup-requested-checkbox'));
    fireEvent.change(screen.getByTestId('pickup-notes-input'), { target: { value: 'Terminal 2' } });
    fireEvent.click(screen.getByTestId('arrival-logistics-save-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('arrival-logistics-saved')).toBeTruthy();
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.parkingNeed).toBe('ev_charging');
    expect(body.vehicleRegistration).toBe('KA01AB1234');
    expect(body.arrivalTransitNumber).toBe('6E 2145');
    expect(body.pickupRequested).toBe(true);
    expect(body.pickupNotes).toBe('Terminal 2');
  });

  it('GUEST-117: InstantRescheduleCard quotes and confirms instant reschedule', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          eligible: true,
          newTotalInr: 6000,
          paidTotalInr: 6000,
          deltaInr: 0,
          newCheckIn: '2026-12-25',
          newCheckOut: '2026-12-27',
        }),
      })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <InstantRescheduleCard
        bookingId={55}
        token="abc"
        currentCheckIn="2026-12-20"
        currentCheckOut="2026-12-22"
      />,
    );

    fireEvent.click(screen.getByTestId('instant-reschedule-toggle'));
    fireEvent.change(screen.getByTestId('reschedule-checkin-input'), { target: { value: '2026-12-25' } });
    fireEvent.change(screen.getByTestId('reschedule-checkout-input'), { target: { value: '2026-12-27' } });
    fireEvent.click(screen.getByTestId('reschedule-check-quote-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('reschedule-confirm-btn')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('reschedule-confirm-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('instant-reschedule-confirmed')).toBeTruthy();
    });
  });

  it('MKT-083: PhotoTourSection groups photos by space and falls back cleanly when empty', () => {
    const { rerender } = render(<PhotoTourSection photoTour={[]} />);
    expect(screen.queryByTestId('photo-tour-section')).toBeNull();

    rerender(
      <PhotoTourSection
        photoTour={[
          { spaceLabel: 'Bedroom 1', photoUrls: ['https://example.com/b1.jpg'] },
          { spaceLabel: 'Kitchen', photoUrls: ['https://example.com/k1.jpg'] },
        ]}
      />,
    );
    expect(screen.getByTestId('photo-tour-section')).toBeTruthy();
    fireEvent.click(screen.getByTestId('photo-tour-pill-1'));
    expect(screen.getByTestId('photo-tour-active-space').textContent).toContain('Kitchen');
  });

  it('MKT-084: ReviewSubcategoryBars renders populated scores and omits 0/null categories', () => {
    render(
      <ReviewSubcategoryBars
        scores={{ cleanliness: 4.9, accuracy: 4.8, checkin: 0, communication: null, location: 4.7, value: 4.6 }}
      />,
    );
    expect(screen.getByTestId('review-subcategory-cleanliness')).toBeTruthy();
    expect(screen.queryByTestId('review-subcategory-checkin')).toBeNull();
    expect(screen.queryByTestId('review-subcategory-communication')).toBeNull();
  });

  it('MKT-085 & MKT-086: AmenityFilterPills renders GST invoice assured and Eco-certified toggles', () => {
    const onGst = vi.fn();
    const onEco = vi.fn();
    render(
      <AmenityFilterPills
        selectedAmenity={null}
        onSelectAmenity={vi.fn()}
        gstInvoiceAssured={false}
        onToggleGstInvoiceAssured={onGst}
        ecoCertified={false}
        onToggleEcoCertified={onEco}
      />,
    );
    fireEvent.click(screen.getByTestId('marketplace-filter-gst-invoice-assured'));
    fireEvent.click(screen.getByTestId('marketplace-filter-eco-certified'));
    expect(onGst).toHaveBeenCalledTimes(1);
    expect(onEco).toHaveBeenCalledTimes(1);
  });
});
