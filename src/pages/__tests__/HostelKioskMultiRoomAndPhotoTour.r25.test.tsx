import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { settle } from '@/test/settle';
import MultiRoomDrawer, {
  computeSuggestedMultiDormSplit,
  getRoomFreeCapacity,
} from '@/components/availability/MultiRoomDrawer';
import type { MultiRoomOption, MultiRoomOptionsResponse } from '@/api/multiRoomClient';
import KioskCheckIn from '@/pages/KioskCheckIn';
import PhotoTourSection, { buildPhotoTourSpaces } from '@/components/property/PhotoTourSection';

describe('Round 25 Batch 3 & CLU-113 Guest Portal Contracts', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('HSL-088: computeSuggestedMultiDormSplit uses availableBeds (not maxGuests) and fills cheapest first', () => {
    const rooms: MultiRoomOption[] = [
      {
        listingId: 201,
        name: 'Expensive 8-Bed Dorm',
        maxGuests: 8,
        availableBeds: 2,
        accommodationType: 'HostelDorm',
        nightlyRate: 900,
        totalStayAmount: 1800,
      },
      {
        listingId: 202,
        name: 'Budget 6-Bed Dorm',
        maxGuests: 6,
        availableBeds: 1,
        accommodationType: 'HostelDorm',
        nightlyRate: 500,
        totalStayAmount: 1000,
      },
      {
        listingId: 203,
        name: 'Private Double',
        maxGuests: 2,
        availableBeds: 2,
        accommodationType: 'PrivateRoom',
        nightlyRate: 1500,
        totalStayAmount: 3000,
      },
    ];

    expect(getRoomFreeCapacity(rooms[0])).toBe(2);
    expect(getRoomFreeCapacity(rooms[1])).toBe(1);

    // Need 3 more beds: cheapest (202, 1 free bed) + next cheapest (201, 2 free beds) = 3 free beds
    const split = computeSuggestedMultiDormSplit(rooms, 3, new Set(), 3);
    expect(split.map((r) => r.listingId)).toEqual([202, 201]);

    // Need 4 more beds: picks all 3 (1 + 2 + 2 = 5)
    const splitMixed = computeSuggestedMultiDormSplit(rooms, 4, new Set(), 3);
    expect(splitMixed.map((r) => r.listingId)).toEqual([202, 201, 203]);
  });

  it('HSL-088: MultiRoomDrawer warns before payment when total free beds cannot seat the group', () => {
    const options: MultiRoomOptionsResponse = {
      enabled: true,
      maxRoomsPerBooking: 3,
      propertyId: 20,
      propertyName: 'Anjuna Hostel',
      currency: 'INR',
      rooms: [
        {
          listingId: 202,
          name: '4-Bed Dorm',
          maxGuests: 4,
          availableBeds: 1,
          accommodationType: 'HostelDorm',
          nightlyRate: 500,
          totalStayAmount: 1000,
        },
      ],
    };

    render(
      <MultiRoomDrawer
        open={true}
        onClose={() => {}}
        anchorListingName="6-Bed Dorm"
        anchorGuests={1}
        totalGroupGuests={5}
        anchorTotal={1200}
        options={options}
        loading={false}
        selectedExtraRooms={[]}
        onToggleRoom={() => {}}
        onBookTogether={() => {}}
      />,
    );

    expect(screen.getByTestId('multi-room-insufficient-capacity')).toHaveTextContent(/Not enough free beds/i);
    expect(screen.getByText(/1 free bed/i)).toBeInTheDocument();
    expect(screen.getByTestId('multi-room-book-together')).toBeDisabled();
  });

  it('HSL-089 & HSL-092: KioskCheckIn requires kiosk key, sends X-Kiosk-Key, shows truthful check-in state and enforces accessReleased', async () => {
    window.localStorage.setItem('atlas_kiosk_key', 'ak_kiosk_test_secret_123');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/damage-waiver/sign')) {
        return new Response(JSON.stringify({ signed: true }), { status: 200 });
      }
      if (url.includes('/accept-house-rules')) {
        return new Response(JSON.stringify({ error: 'HOUSE_RULES_NOT_PENDING' }), { status: 409 });
      }
      if (url.includes('/complete')) {
        return new Response(
          JSON.stringify({
            message: 'Check-in complete.',
            checkedIn: false,
            bookingStatus: 'Confirmed',
            accessReleased: false,
            bunkLabel: null,
            doorCode: null,
            accessBlockedReason: 'Upload your government ID in pre-arrival check-in to unlock your bunk assignment and door code.',
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          bookingRef: 'ATL-701',
          listingName: 'Goa 6-Bed',
          guestName: 'Aarav Sharma',
          checkinDate: '2027-02-10',
          checkoutDate: '2027-02-12',
          checkinTime: '14:00',
          checkoutTime: '11:00',
          doorCode: '',
          accessReleased: false,
        }),
        { status: 200 },
      );
    });

    // Mock canvas getContext for signature pad in JSDOM
    const mockCtx = {
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      clearRect: vi.fn(),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx as unknown as CanvasRenderingContext2D);

    render(
      <MemoryRouter>
        <KioskCheckIn />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId('kiosk-begin-btn'));
    fireEvent.change(screen.getByTestId('kiosk-ref-input'), { target: { value: 'ATL-701' } });
    fireEvent.change(screen.getByTestId('kiosk-lastname-input'), { target: { value: 'Sharma' } });
    fireEvent.click(screen.getByTestId('kiosk-lookup-submit'));

    await settle();
    screen.getByTestId('kiosk-id-scan-screen');
    // Verify X-Kiosk-Key header was sent on lookup
    const firstCallHeaders = (fetchMock.mock.calls[0]?.[1]?.headers ?? {}) as Record<string, string>;
    expect(firstCallHeaders['X-Kiosk-Key']).toBe('ak_kiosk_test_secret_123');

    fireEvent.click(screen.getByTestId('kiosk-id-skip-btn'));
    await settle();
    screen.getByTestId('kiosk-rules-screen');

    const pad = screen.getByTestId('kiosk-signature-pad');
    (pad as unknown as { setPointerCapture: () => void }).setPointerCapture = vi.fn();
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 50, clientY: 50 });
    fireEvent.pointerUp(pad, { pointerId: 1 });

    fireEvent.click(screen.getByTestId('kiosk-rules-confirm-btn'));

    await settle();
    expect(screen.getByTestId('kiosk-pass-screen')).toBeInTheDocument();
    // Truthful heading when checkedIn is false
    expect(screen.getByTestId('kiosk-pass-heading')).toHaveTextContent('Check-in details received, the desk will confirm');
    // Pre-arrival gate withholds door code & bunk and explains why
    expect(screen.getByTestId('kiosk-access-blocked')).toHaveTextContent(/Upload your government ID/i);
    expect(screen.queryByTestId('kiosk-door-code')).not.toBeInTheDocument();
  });

  it('CLU-113: buildPhotoTourSpaces groups tagged photos by roomTag in sortOrder and falls back cleanly when untagged', () => {
    const spaces = buildPhotoTourSpaces(null, [
      { url: 'https://cdn.example/b2.jpg', roomTag: 'Bedroom 2', sortOrder: 2 },
      { url: 'https://cdn.example/b1.jpg', roomTag: 'Bedroom 1', sortOrder: 1 },
      { url: 'https://cdn.example/untagged.jpg', roomTag: null, sortOrder: 3 },
    ]);
    expect(spaces.map((s) => s.spaceLabel)).toEqual(['Bedroom 1', 'Bedroom 2']);

    const { rerender } = render(<PhotoTourSection photoTour={spaces} />);
    expect(screen.getByTestId('photo-tour-section')).toBeInTheDocument();
    expect(screen.getByTestId('photo-tour-pill-0')).toHaveTextContent('Bedroom 1 (1)');
    expect(screen.getByTestId('photo-tour-pill-1')).toHaveTextContent('Bedroom 2 (1)');

    // Untagged fallback renders nothing
    const emptySpaces = buildPhotoTourSpaces(null, [{ url: 'https://cdn.example/a.jpg', roomTag: null }]);
    expect(emptySpaces).toEqual([]);
    rerender(<PhotoTourSection photoTour={emptySpaces} />);
    expect(screen.queryByTestId('photo-tour-section')).not.toBeInTheDocument();
  });
});
