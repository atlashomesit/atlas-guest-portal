/**
 * @vitest-environment jsdom
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '@/test/settle';
import GuestAssistant from '../GuestAssistant';

describe('AGT-084: GuestAssistant thumbs-up / thumbs-down feedback on AI replies', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 393 });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders accessible thumbs-up and thumbs-down controls on AI replies and posts to /api/public/guest-chat/feedback', async () => {
    const feedbackCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/faq')) {
        return new Response(JSON.stringify([{ q: 'Check-in time?', a: '2:00 PM' }]), { status: 200 });
      }
      if (url.includes('/api/public/chat/session/')) {
        return new Response(
          JSON.stringify({
            messages: [
              { id: 701, direction: 'inbound', senderName: 'You', body: 'Is late check-in allowed?', sentAtUtc: '2026-12-12T01:00:00Z' },
              { id: 702, direction: 'outbound', senderName: 'Assistant', body: 'Check-in is from 2 PM.', sentAtUtc: '2026-12-12T01:00:02Z' },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/public/chat') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            reply: 'Check-in is from 2 PM.',
            source: 'faq',
            sessionId: 'web:sess-agt084',
            assistantMessageId: 702,
          }),
          { status: 200 },
        );
      }
      if (url.includes('/api/public/guest-chat/feedback') && init?.method === 'POST') {
        feedbackCalls.push({ url, body: JSON.parse(String(init.body || '{}')) as Record<string, unknown> });
        return new Response(JSON.stringify({ ok: true, feedbackId: 'fb_1', routedToCorrections: true }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });

    render(<GuestAssistant listingId={11} tenantSlug="atlas-homes" tenantId={1} />);
    await settle();

    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();

    fireEvent.change(screen.getByTestId('webchat-message'), { target: { value: 'Is late check-in allowed?' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();

    const upBtn = screen.getByTestId('webchat-feedback-up-702');
    const downBtn = screen.getByTestId('webchat-feedback-down-702');
    expect(upBtn).toHaveAttribute('aria-label', 'Helpful reply');
    expect(downBtn).toHaveAttribute('aria-label', 'Not helpful reply');
    expect(upBtn).toHaveAttribute('aria-pressed', 'false');
    expect(downBtn).toHaveAttribute('aria-pressed', 'false');

    // Click thumbs down -> immediately sends feedback and reveals optional comment box
    fireEvent.click(downBtn);
    await settle();

    expect(downBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('webchat-feedback-status-702')).toHaveTextContent(/shared with the host/i);
    expect(feedbackCalls.length).toBe(1);
    expect(feedbackCalls[0].body).toMatchObject({
      tenantSlug: 'atlas-homes',
      sessionId: 'web:sess-agt084',
      messageId: '702',
      rating: 'down',
      replyText: 'Check-in is from 2 PM.',
    });

    // Submit optional correction note
    fireEvent.change(screen.getByTestId('webchat-feedback-comment-input-702'), {
      target: { value: 'Check-in is actually 1 PM' },
    });
    fireEvent.click(screen.getByTestId('webchat-feedback-comment-submit-702'));
    await settle();

    expect(feedbackCalls.length).toBe(2);
    expect(feedbackCalls[1].body).toMatchObject({
      rating: 'down',
      comment: 'Check-in is actually 1 PM',
    });
    expect(screen.getByTestId('webchat-feedback-status-702')).toHaveTextContent(/sent to host for review/i);

    // Clicking thumbs up updates rating to 'up'
    fireEvent.click(upBtn);
    await settle();
    expect(upBtn).toHaveAttribute('aria-pressed', 'true');
    expect(feedbackCalls[2].body).toMatchObject({
      tenantSlug: 'atlas-homes',
      sessionId: 'web:sess-agt084',
      messageId: '702',
      rating: 'up',
    });
  });
});
