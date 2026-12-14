import { settle } from '@/test/settle';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  RemoteUnlockCard,
  DeviceTrustOtpPrompt,
  ArrivalConditionPhotosCard,
  EmailOptInAndReceiptForwardCard,
  SignedRegistrationPdfButton,
  VerifiedTravelerPhotoStrip,
  MarketplaceWave20Badges,
  evaluateConditionalSurveyQuestions,
} from './GuestPortalWave20Cards';

describe('Stage 3 Wave 3 Guest Portal & Marketplace Cards (GUEST-161..165, MKT-130..134, REV-160)', () => {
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

  it('GUEST-163..165: arrival photos, email opt-in/forward, and signed registration PDF', () => {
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
    fireEvent.click(screen.getByText('Add arrival photo'));
    expect(onUpload).toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'guest@example.com' } });
    fireEvent.click(screen.getByText('Save email'));
    expect(onSaveEmail).toHaveBeenCalledWith('guest@example.com');

    fireEvent.change(screen.getByLabelText('Company accounts email'), { target: { value: 'accounts@corp.in' } });
    fireEvent.click(screen.getByText('Forward receipt'));
    expect(onForward).toHaveBeenCalledWith('accounts@corp.in');

    expect(screen.getByText(/Download signed registration & agreement PDF/)).toBeTruthy();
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
});
