import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useParams } from 'react-router-dom';
import { LegacyPropertyRedirect, MyBookingAliasRedirect } from '../App';

function DestinationProbe() {
  const location = useLocation();
  const params = useParams();
  return (
    <div data-testid="dest-probe">
      <span data-testid="dest-path">{location.pathname}</span>
      <span data-testid="dest-search">{location.search}</span>
      <span data-testid="dest-params">{JSON.stringify(params)}</span>
    </div>
  );
}

describe('TVOI-067 & TVOI-088: Voice WhatsApp checkout & booking links resolve to real routed pages', () => {
  it('routes /property_details/:id preserving checkIn, checkOut, guests, and utm_source', () => {
    render(
      <MemoryRouter initialEntries={['/property_details/101?checkIn=2026-12-20&checkOut=2026-12-22&guests=3&utm_source=guest_voice']}>
        <Routes>
          <Route path="/property_details/:id" element={<LegacyPropertyRedirect />} />
          <Route path="/homes/:propertySlug/:unitSlug" element={<DestinationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('dest-path')).toHaveTextContent('/homes/atlas-homes/101');
    expect(screen.getByTestId('dest-search')).toHaveTextContent(
      '?checkIn=2026-12-20&checkOut=2026-12-22&guests=3&utm_source=guest_voice',
    );
  });

  it('routes legacy /listings/:id alias to the canonical property details page preserving query params', () => {
    render(
      <MemoryRouter initialEntries={['/listings/205?checkIn=2026-12-24&checkOut=2026-12-26&guests=2']}>
        <Routes>
          <Route path="/listings/:id" element={<LegacyPropertyRedirect />} />
          <Route path="/homes/:propertySlug/:unitSlug" element={<DestinationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('dest-path')).toHaveTextContent('/homes/atlas-homes/205');
    expect(screen.getByTestId('dest-search')).toHaveTextContent(
      '?checkIn=2026-12-24&checkOut=2026-12-26&guests=2',
    );
  });

  it('routes legacy /my-booking/:bookingId alias to /booking/:bookingId preserving query params', () => {
    render(
      <MemoryRouter initialEntries={['/my-booking/9001?t=abc123']}>
        <Routes>
          <Route path="/my-booking/:bookingId" element={<MyBookingAliasRedirect />} />
          <Route path="/booking/:bookingId" element={<DestinationProbe />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('dest-path')).toHaveTextContent('/booking/9001');
    expect(screen.getByTestId('dest-search')).toHaveTextContent('?t=abc123');
  });
});
