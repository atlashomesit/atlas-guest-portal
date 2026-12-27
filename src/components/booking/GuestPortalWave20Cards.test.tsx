import { settle } from '@/test/settle';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import {
  RemoteUnlockCard,
  DeviceTrustOtpPrompt,
  ArrivalConditionPhotosCard,
  EmailOptInAndReceiptForwardCard,
  SignedRegistrationPdfButton,
  GuestPortalWave20Section,
  VerifiedTravelerPhotoStrip,
  MarketplaceWave20Badges,
  evaluateConditionalSurveyQuestions,
} from './GuestPortalWave20Cards';

vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: () => ({ 'X-Tenant-Slug': 'atlas' }),
}));

function makeJpegFile(name = 'hallway-scuff.jpg'): File {
  // Valid JPEG SOI + EOI magic bytes (FF D8 FF E0 ... FF D9)
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  const file = new File([jpegBytes], name, { type: 'image/jpeg' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: async () => jpegBytes.buffer,
  });
  return file;
}

describe('Stage 3 Wave 3 Guest Portal & Marketplace Cards (GUEST-161..165, GUEST-173, MKT-130..134, REV-160)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('GUEST-161: unlocks door during active stay and shows live status', async () => {
    const onUnlock = vi.fn().mockResolvedValue({ unlocked: true, message: 'Main door unlocked.' });
    render(<RemoteUnlockCard hasSmartLock isActiveStay onUnlock={onUnlock} />);
    fireEvent.click(screen.getByText('Unlock door'));
    await settle(); expect(screen.getByRole('status').textContent).toBe('Main door unlocked.');
  });

  it('GUEST-162: prompts for 6-digit OTP on older unrecognized device', () => {
    const onVerify = vi.fn();
    render(<DeviceTrustOtpPrompt requiresOtpStepUp maskedTarget="******3210" onVerifyOtp={onVerify} />);
    fireEvent.change(screen.getByLabelText('6-digit OTP'), { target: { value: '123456' } });
    fireEvent.click(screen.getByText('Verify OTP'));
    expect(onVerify).toHaveBeenCalledWith('123456');
  });

  it('GUEST-163 / GUEST-173..165: arrival photos require a real image file, encode base64, email opt-in/forward, and signed registration PDF', async () => {
    const onUpload = vi.fn();
    const onSaveEmail = vi.fn();
    const onForward = vi.fn();
    render(
      <>
        <ArrivalConditionPhotosCard onUpload={onUpload} />
        <EmailOptInAndReceiptForwardCard onSaveEmail={onSaveEmail} onForwardReceipt={onForward} />
        <SignedRegistrationPdfButton isSigned pdfUrl="/api/public/bookings/BK5/registration-agreement.pdf" />
      </>
    );

    const fileInput = screen.getByTestId('arrival-photo-file-input') as HTMLInputElement;
    expect(fileInput.getAttribute('accept')).toBe('image/*');
    expect(fileInput.getAttribute('capture')).toBe('environment');

    // Upload button stays disabled until a real photo is chosen (never posts empty base64Content)
    const uploadBtn = screen.getByTestId('arrival-photo-upload-btn') as HTMLButtonElement;
    expect(uploadBtn.disabled).toBe(true);

    fireEvent.change(fileInput, { target: { files: [makeJpegFile('wall-mark.jpg')] } });
    await settle();
    expect(screen.getByTestId('arrival-photo-selected-preview')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Photo caption'), { target: { value: 'Minor scuff near door' } });
    fireEvent.click(uploadBtn);
    await settle();

    expect(onUpload).toHaveBeenCalledTimes(1);
    const [fileName, caption, base64Content] = onUpload.mock.calls[0];
    expect(fileName).toBe('wall-mark.jpg');
    expect(caption).toBe('Minor scuff near door');
    expect(typeof base64Content).toBe('string');
    expect(base64Content.length).toBeGreaterThan(8);
    expect(base64Content.startsWith('data:')).toBe(false);

    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'guest@example.com' } });
    fireEvent.click(screen.getByText('Save email'));
    expect(onSaveEmail).toHaveBeenCalledWith('guest@example.com');

    fireEvent.change(screen.getByLabelText('Company accounts email'), { target: { value: 'accounts@corp.in' } });
    fireEvent.click(screen.getByText('Forward receipt'));
    expect(onForward).toHaveBeenCalledWith('accounts@corp.in');

    expect(screen.getByText(/Download signed registration & agreement PDF/)).toBeTruthy();
  });

  it('GUEST-173: GuestPortalWave20Section fetches existing arrival photos on expand and uploads non-empty base64 payload at 393px', async () => {
    Object.defineProperty(window, 'innerWidth', { value: 393, configurable: true });
    let postedBody: Record<string, unknown> | null = null;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes('/arrival-condition-photos') && method === 'GET') {
        return new Response(
          JSON.stringify([
            {
              id: 'ph-existing-1',
              fileName: 'living-room.jpg',
              caption: 'Existing photo',
              storageUri: 'https://cdn.example/living-room.jpg',
              uploadedAtUtc: '2026-12-18T10:00:00Z',
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/arrival-condition-photos') && method === 'POST') {
        postedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            id: 'ph-new-2',
            fileName: postedBody.fileName,
            caption: postedBody.caption,
            storageUri: 'blob://arrival-condition/1/101/ph-new-2',
            uploadedAtUtc: '2026-12-18T10:05:00Z',
          }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 200 });
    });

    render(<GuestPortalWave20Section bookingRef="101" bookingToken="tok-123" />);
    // Zero API calls before expanding
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('toggle-guest-wave20-tools'));
    await settle();

    // Fetched existing thumbnail from GET /arrival-condition-photos
    expect(screen.getByText('Arrival condition photos (1/5)')).toBeTruthy();
    expect(screen.getByText('living-room.jpg')).toBeTruthy();
    expect(screen.getAllByTestId('arrival-photo-thumbnail')).toHaveLength(1);

    // Select real image and upload
    fireEvent.change(screen.getByTestId('arrival-photo-file-input'), {
      target: { files: [makeJpegFile('balcony-lock.jpg')] },
    });
    await settle();
    fireEvent.change(screen.getByLabelText('Photo caption'), { target: { value: 'Balcony latch check' } });
    fireEvent.click(screen.getByTestId('arrival-photo-upload-btn'));
    await settle();

    expect(postedBody).not.toBeNull();
    expect(postedBody!.fileName).toBe('balcony-lock.jpg');
    expect(postedBody!.caption).toBe('Balcony latch check');
    expect(String(postedBody!.base64Content).length).toBeGreaterThan(8);
    expect(screen.getByText('Arrival condition photos (2/5)')).toBeTruthy();
    expect(screen.getAllByTestId('arrival-photo-thumbnail')).toHaveLength(2);
  });

  it('MKT-130..134 & REV-160: excludes sub-4-star photos, renders badges, and evaluates conditional survey skip logic', () => {
    render(
      <>
        <VerifiedTravelerPhotoStrip
          photos={[
            { reviewId: 1, rating: 5, guestName: 'Ravi', photoUrl: 'https://cdn/ok.jpg' },
            { reviewId: 2, rating: 3, guestName: 'Low', photoUrl: 'https://cdn/low.jpg' },
            { reviewId: 3, rating: 5, isPhotoHidden: true, guestName: 'Hidden', photoUrl: 'https://cdn/h.jpg' },
          ]}
        />
        <MarketplaceWave20Badges
          replySpeedBadge="Replies within 30 mins"
          includedPerks={[{ code: 'breakfast', label: 'Breakfast included' }]}
          groupMatchLabel="3 rooms fit 7 guests · ₹13,200 total"
          vibeTags={['Quiet', 'Walkable']}
          walkabilitySummary="5 mins walk to beach"
        />
      </>
    );
    expect(screen.getByText('With guest photos (1)')).toBeTruthy();
    expect(screen.getByText('Replies within 30 mins')).toBeTruthy();
    expect(screen.getByText('Breakfast included')).toBeTruthy();
    expect(screen.getByText(/3 rooms fit 7 guests/)).toBeTruthy();
    expect(screen.getByText(/5 mins walk to beach/)).toBeTruthy();

    const visible = evaluateConditionalSurveyQuestions(
      [
        { id: 'q1', label: 'Cleanliness follow-up', triggerMaxStars: 3 },
        { id: 'q2', label: 'Breakfast feedback', triggerMealPlans: ['CP', 'MAP'] },
        { id: 'q3', label: 'General feedback' },
      ],
      5,
      'EP'
    );
    expect(visible.map((q) => q.id)).toEqual(['q3']);
  });

  it('STAY-007-FE: shows "Get email updates & receipts" and sends documentType="receipt" when host has no GSTIN or stay is OTA-prepaid', async () => {
    let forwardedBody: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/arrival-condition-photos')) {
        return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/forward-receipt')) {
        forwardedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200 });
    });

    render(<GuestPortalWave20Section bookingRef="BK-101" bookingToken="tok-101" canEditB2bGst={false} />);
    fireEvent.click(screen.getByTestId('toggle-guest-wave20-tools'));
    await settle();

    expect(screen.getByText('Get email updates & receipts')).toBeTruthy();
    expect(screen.queryByText('Get email updates & invoices')).toBeNull();

    fireEvent.change(screen.getByLabelText('Company accounts email'), { target: { value: 'finance@example.com' } });
    fireEvent.click(screen.getByText('Forward receipt'));
    await settle();

    expect(forwardedBody).toEqual({ recipientEmail: 'finance@example.com', documentType: 'receipt' });
  });

  it('STAY-007-FE: shows "Get email updates & invoices" and sends documentType="gst_invoice" when canIssueGstInvoice is true', async () => {
    let forwardedBody: Record<string, unknown> | null = null;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/arrival-condition-photos')) {
        return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/forward-receipt')) {
        forwardedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('{}', { status: 200 });
    });

    render(<GuestPortalWave20Section bookingRef="BK-102" bookingToken="tok-102" canIssueGstInvoice={true} />);
    fireEvent.click(screen.getByTestId('toggle-guest-wave20-tools'));
    await settle();

    expect(screen.getByText('Get email updates & invoices')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Company accounts email'), { target: { value: 'tax@example.com' } });
    fireEvent.click(screen.getByText('Forward receipt'));
    await settle();

    expect(forwardedBody).toEqual({ recipientEmail: 'tax@example.com', documentType: 'gst_invoice' });
  });
});
