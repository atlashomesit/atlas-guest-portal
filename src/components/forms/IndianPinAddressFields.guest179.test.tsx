import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { IndianPinAddressFields } from './IndianPinAddressFields';
import { lookupIndianPinCode } from '@/utils/indianPinCodeLookup';

function Harness() {
  const [pin, setPin] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  return (
    <IndianPinAddressFields
      pinCode={pin}
      city={city}
      state={state}
      onPinCodeChange={setPin}
      onCityChange={setCity}
      onStateChange={setState}
      idPrefix="test-addr"
      testIdPrefix="checkout-address"
    />
  );
}

describe('GUEST-179: Offline Indian PIN code auto-fill for city & canonical state at 393px', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 393, configurable: true });
  });

  afterEach(() => {
    cleanup();
  });

  it('resolves canonical Indian city and state from 6-digit PIN prefixes offline', () => {
    expect(lookupIndianPinCode('500034')).toEqual({
      pinCode: '500034',
      city: 'Hyderabad',
      state: 'Telangana',
    });
    expect(lookupIndianPinCode('560001')).toEqual({
      pinCode: '560001',
      city: 'Bengaluru',
      state: 'Karnataka',
    });
    expect(lookupIndianPinCode('403516')).toEqual({
      pinCode: '403516',
      city: 'Goa',
      state: 'Goa',
    });
    expect(lookupIndianPinCode('194101')).toEqual({
      pinCode: '194101',
      city: 'Leh',
      state: 'Ladakh',
    });
    expect(lookupIndianPinCode('682555')).toEqual({
      pinCode: '682555',
      city: 'Kavaratti',
      state: 'Lakshadweep',
    });
    expect(lookupIndianPinCode('5000')).toBeNull();
    expect(lookupIndianPinCode('000000')).toBeNull();
  });

  it('auto-populates city and canonical state on 6-digit PIN entry and allows manual override at 393px', () => {
    render(<Harness />);

    const pinInput = screen.getByTestId('checkout-address-pin-input') as HTMLInputElement;
    const cityInput = screen.getByTestId('checkout-address-city-input') as HTMLInputElement;
    const stateSelect = screen.getByTestId('checkout-address-state-select') as HTMLSelectElement;

    // Partial PIN does not auto-fill yet
    fireEvent.change(pinInput, { target: { value: '5000' } });
    expect(cityInput.value).toBe('');
    expect(stateSelect.value).toBe('');

    // 6-digit PIN auto-populates Hyderabad + Telangana
    fireEvent.change(pinInput, { target: { value: '500034' } });
    expect(pinInput.value).toBe('500034');
    expect(cityInput.value).toBe('Hyderabad');
    expect(stateSelect.value).toBe('Telangana');
    expect(screen.getByTestId('checkout-address-pin-autofill-hint')).toHaveTextContent(/Hyderabad, Telangana/);

    // Guest can manually override both city and state freely
    fireEvent.change(cityInput, { target: { value: 'Secunderabad' } });
    fireEvent.change(stateSelect, { target: { value: 'Andhra Pradesh' } });
    expect(cityInput.value).toBe('Secunderabad');
    expect(stateSelect.value).toBe('Andhra Pradesh');
  });
});
