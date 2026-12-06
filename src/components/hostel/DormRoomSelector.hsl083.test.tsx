import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import DormRoomSelector, { matchesBackpackerAmenities } from './DormRoomSelector';

describe('DormRoomSelector backpacker amenities (HSL-083)', () => {
  const bedOptions = [
    {
      id: 'pod-1',
      bedType: 'Lower Bunk',
      availableBeds: 3,
      pricePerBed: 799,
      amenities: ['Privacy curtain', 'Reading light', 'Power socket', 'Under-bed locker', 'En-suite bathroom'],
    },
    {
      id: 'pod-2',
      bedType: 'Upper Bunk',
      availableBeds: 5,
      pricePerBed: 599,
      amenities: ['Reading light', 'Power socket', 'Under-bed locker'],
    },
  ];

  it('renders backpacker amenity pills on bed options and filters by En-suite and Privacy curtain chips', () => {
    const onAmenityFiltersChange = vi.fn();
    render(
      <DormRoomSelector
        roomName="6-Bed Backpacker Dorm"
        bedOptions={bedOptions}
        dormAmenities={['Privacy curtain', 'Reading light', 'Power socket', 'Under-bed locker', 'En-suite bathroom']}
        onAmenityFiltersChange={onAmenityFiltersChange}
      />,
    );

    expect(screen.getByTestId('dorm-bed-amenities-pod-1')).toHaveTextContent('Privacy curtain');
    expect(screen.getByTestId('dorm-bed-amenities-pod-1')).toHaveTextContent('En-suite bathroom');
    expect(screen.getByTestId('dorm-bed-option-pod-1')).toBeInTheDocument();
    expect(screen.getByTestId('dorm-bed-option-pod-2')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('amenity-filter-en-suite'));
    expect(onAmenityFiltersChange).toHaveBeenCalledWith(['en-suite']);
    expect(screen.getByTestId('dorm-bed-option-pod-1')).toBeInTheDocument();
    expect(screen.queryByTestId('dorm-bed-option-pod-2')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('amenity-filter-privacy-curtain'));
    expect(onAmenityFiltersChange).toHaveBeenLastCalledWith(['en-suite', 'privacy-curtain']);
    expect(screen.getByTestId('dorm-bed-option-pod-1')).toBeInTheDocument();
  });

  it('shows empty state and clears filters when no bed option matches', () => {
    render(
      <DormRoomSelector
        roomName="Basic Dorm"
        bedOptions={[
          { id: 'basic-1', bedType: 'Single Bed', availableBeds: 4, amenities: ['Power socket'] },
        ]}
      />,
    );

    fireEvent.click(screen.getByTestId('amenity-filter-en-suite'));
    expect(screen.getByTestId('dorm-amenity-filter-empty')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('dorm-amenity-filter-clear'));
    expect(screen.getByTestId('dorm-bed-option-basic-1')).toBeInTheDocument();
  });

  it('matchesBackpackerAmenities handles case-insensitive terms', () => {
    expect(matchesBackpackerAmenities(['Under-bed Locker', 'En-suite Bathroom'], ['locker', 'en-suite'])).toBe(true);
    expect(matchesBackpackerAmenities(['Power Socket'], ['privacy-curtain'])).toBe(false);
  });
});
