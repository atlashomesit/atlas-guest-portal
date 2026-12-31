import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import MultiRoomDrawer from './MultiRoomDrawer';
import { splitPartyAcrossRooms } from '@/utils/splitParty';

describe('MultiRoomDrawer (CLU-038)', () => {
  it('enforces max rooms cap and triggers onBookTogether when 2+ rooms are selected', () => {
    const onToggleRoom = vi.fn();
    const onBookTogether = vi.fn();
    const roomB = { listingId: 102, name: 'Garden Suite', maxGuests: 2, nightlyRate: 3000, totalStayAmount: 6000 };
    const roomC = { listingId: 103, name: 'Pool Room', maxGuests: 2, nightlyRate: 3500, totalStayAmount: 7000 };

    render(
      <MultiRoomDrawer
        open
        onClose={vi.fn()}
        anchorListingName="Master Suite"
        anchorGuests={2}
        anchorTotal={8000}
        loading={false}
        options={{
          enabled: true,
          maxRoomsPerBooking: 2,
          propertyId: 5,
          propertyName: 'Sunset Villa',
          currency: 'INR',
          rooms: [roomB, roomC],
        }}
        selectedExtraRooms={[roomB]}
        onToggleRoom={onToggleRoom}
        onBookTogether={onBookTogether}
      />,
    );

    expect(screen.getByTestId('multi-room-summary-count').textContent).toContain('2 rooms');
    expect((screen.getByTestId('multi-room-add-103') as HTMLButtonElement).disabled).toBe(true);

    const bookBtn = screen.getByTestId('multi-room-book-together') as HTMLButtonElement;
    expect(bookBtn.disabled).toBe(false);
    fireEvent.click(bookBtn);
    expect(onBookTogether).toHaveBeenCalledTimes(1);
  });

  it('auto-selects multiple dorms and private rooms when group exceeds anchor dorm beds', () => {
    const onToggleRoom = vi.fn();
    const dorm2 = { listingId: 202, name: '6-Bed Female Dorm', maxGuests: 3, nightlyRate: 700, totalStayAmount: 1400 };
    const privRoom = { listingId: 203, name: 'Private Double Room', maxGuests: 2, nightlyRate: 2500, totalStayAmount: 5000 };

    render(
      <MultiRoomDrawer
        open
        onClose={vi.fn()}
        anchorListingName="4-Bed Mixed Dorm"
        anchorGuests={2}
        totalGroupGuests={7}
        anchorTotal={1200}
        loading={false}
        options={{
          enabled: true,
          maxRoomsPerBooking: 4,
          propertyId: 9,
          propertyName: 'Backpacker Hub',
          currency: 'INR',
          rooms: [dorm2, privRoom],
        }}
        selectedExtraRooms={[]}
        onToggleRoom={onToggleRoom}
        onBookTogether={vi.fn()}
      />,
    );

    expect(screen.getByTestId('multi-room-group-split-status').textContent).toContain('Group of 7: 2 in primary, select 5 more');
    const autoBtn = screen.getByTestId('multi-room-auto-split');
    fireEvent.click(autoBtn);
    expect(onToggleRoom).toHaveBeenCalledTimes(2);
    expect(onToggleRoom).toHaveBeenNthCalledWith(1, dorm2);
    expect(onToggleRoom).toHaveBeenNthCalledWith(2, privRoom);
  });

  const room = (listingId: number, maxGuests: number) => ({ listingId, name: `Room ${listingId}`, maxGuests, availableBeds: maxGuests, nightlyRate: 0, totalStayAmount: 999999 });
  const drawer = (anchorLine: { guests: number; amount: number | null; failed: boolean }, roomLines: Record<number, { guests: number; amount: number | null; failed: boolean }>, selected: ReturnType<typeof room>[], extra: { partyTooBig?: boolean } = {}) => (
    <MultiRoomDrawer
      open
      onClose={vi.fn()}
      anchorListingName="Room 1"
      anchorGuests={anchorLine.guests}
      anchorTotal={888888}
      anchorLine={anchorLine}
      roomLines={roomLines}
      loading={false}
      options={{ enabled: true, maxRoomsPerBooking: 4, propertyId: 1, propertyName: 'P', currency: 'INR', rooms: [room(2, 4), room(3, 4)] }}
      selectedExtraRooms={selected}
      onToggleRoom={vi.fn()}
      onBookTogether={vi.fn()}
      {...extra}
    />
  );

  it('GCP-053: shares add up to the party and no room is over its limit', () => {
    const [anchor, second] = splitPartyAcrossRooms(6, [4, 4])!;
    expect(anchor + second).toBe(6);
    expect(anchor).toBeLessThanOrEqual(4);
    expect(second).toBeLessThanOrEqual(4);
    render(drawer({ guests: anchor, amount: 5000, failed: false }, { 2: { guests: second, amount: 5000, failed: false } }, [room(2, 4)]));
    expect(screen.getByTestId('multi-room-anchor-line').textContent).toContain('3 guests');
    expect(screen.getByTestId('multi-room-line-2').textContent).toContain('3 guests');
  });

  it('GCP-052: lists each room at its share price, for 1 guest and for the largest party', () => {
    render(drawer({ guests: 1, amount: 3000, failed: false }, { 2: { guests: 1, amount: 2500, failed: false }, 3: { guests: 1, amount: 2000, failed: false } }, []));
    expect(screen.getByTestId('multi-room-line-2').textContent).toContain('1 guest, ₹2,500');
    expect(screen.getByTestId('multi-room-anchor-line').textContent).toContain('1 guest, ₹3,000');
    expect(screen.queryByText(/9,99,999/)).toBeNull();
    cleanup();
    render(drawer({ guests: 4, amount: 4200, failed: false }, { 2: { guests: 4, amount: 3900, failed: false } }, [room(2, 4)]));
    expect(screen.getByTestId('multi-room-line-2').textContent).toContain('4 guests, ₹3,900');
  });

  it('GCP-052: the total equals the sum of the lines', () => {
    render(drawer({ guests: 3, amount: 4100, failed: false }, { 2: { guests: 3, amount: 3300, failed: false } }, [room(2, 4)]));
    expect(screen.getByTestId('multi-room-summary-count').textContent).toContain('₹7,400');
    expect((screen.getByTestId('multi-room-book-together') as HTMLButtonElement).disabled).toBe(false);
  });

  it('GCP-052: Book is off while a picked room has no price', () => {
    render(drawer({ guests: 3, amount: 4100, failed: false }, { 2: { guests: 3, amount: null, failed: false } }, [room(2, 4)]));
    expect((screen.getByTestId('multi-room-book-together') as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    render(drawer({ guests: 3, amount: null, failed: true }, { 2: { guests: 3, amount: 3300, failed: false } }, [room(2, 4)]));
    expect((screen.getByTestId('multi-room-book-together') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('multi-room-anchor-line').textContent).toContain('Price not available');
  });

  it('GCP-053: Book is off and says to add a room while the rooms cannot hold the party', () => {
    render(drawer({ guests: 4, amount: 4100, failed: false }, { 2: { guests: 4, amount: 3300, failed: false } }, [room(2, 4)], { partyTooBig: true }));
    expect((screen.getByTestId('multi-room-book-together') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('multi-room-party-too-big').textContent).toBe('Add one more room');
  });

  it('R14 GCP-153 (GCP8-P2-R13-04): recognizes legacy Hostel (quantity > 1) as a bed dorm while keeping Hostel (quantity === 1) as a private room', () => {
    const legacyDorm = {
      listingId: 301,
      name: '6-Bed Legacy Hostel Dorm',
      maxGuests: 6,
      availableBeds: 4,
      accommodationType: 'Hostel',
      quantity: 6,
      nightlyRate: 600,
      totalStayAmount: 1200,
    };
    const wholeRoomPrivate = {
      listingId: 302,
      name: 'Private Whole Dorm Room',
      maxGuests: 6,
      availableBeds: 6,
      accommodationType: 'Hostel',
      quantity: 1,
      nightlyRate: 3500,
      totalStayAmount: 7000,
    };

    render(
      <MultiRoomDrawer
        open
        onClose={vi.fn()}
        anchorListingName="Primary Room"
        anchorGuests={2}
        anchorTotal={4000}
        anchorLine={{ guests: 2, amount: 4000, failed: false }}
        roomLines={{
          301: { guests: 2, amount: 1200, failed: false },
          302: { guests: 4, amount: 7000, failed: false },
        }}
        loading={false}
        options={{
          enabled: true,
          maxRoomsPerBooking: 4,
          propertyId: 12,
          propertyName: 'Nomad Hostel',
          currency: 'INR',
          rooms: [legacyDorm, wholeRoomPrivate],
        }}
        selectedExtraRooms={[legacyDorm]}
        onToggleRoom={vi.fn()}
        onBookTogether={vi.fn()}
      />,
    );

    const legacyOption = screen.getByTestId('multi-room-option-301');
    expect(legacyOption.textContent).toContain('4 free beds');
    expect(screen.getByTestId('multi-room-line-301').textContent).toContain('2 beds');

    const wholeOption = screen.getByTestId('multi-room-option-302');
    expect(wholeOption.textContent).toContain('Up to 6 guests');
    expect(screen.getByTestId('multi-room-line-302').textContent).toContain('4 guests');
  });
});
