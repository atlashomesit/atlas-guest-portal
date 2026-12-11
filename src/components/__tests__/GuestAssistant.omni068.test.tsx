import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '../../test/settle';
import GuestAssistant from '../GuestAssistant';

describe('GuestAssistant OMNI-068 persistent website chat & host replies', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends sessionId + visitor contact details, shows 90-day retention note, and renders host reply from session poll', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/faq')) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ q: 'Is parking free?', a: 'Yes, free on-site parking.' }],
        };
      }
      if (url.includes('/api/public/chat/session/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            sessionId: 'web:sess_test',
            retentionNote: 'Your chat messages and contact details are kept for up to 90 days so the host can reply.',
            messages: [
              { id: 1, direction: 'inbound', senderName: 'Karan', body: 'Early check-in possible?', sentAtUtc: '2026-12-07T09:00:00Z' },
              { id: 2, direction: 'outbound', senderName: 'Host', body: 'Yes Karan, 11 AM works!', sentAtUtc: '2026-12-07T09:02:00Z' },
            ],
          }),
        };
      }
      if (url.includes('/api/public/chat') && init?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            reply: 'Thanks! The host has received your message.',
            sessionId: 'web:sess_test',
            conversationId: 77,
            retentionNote: 'Your chat messages and contact details are kept for up to 90 days so the host can reply.',
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<GuestAssistant listingId={42} tenantId={1} />);
    await settle();

    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();

    fireEvent.change(screen.getByLabelText('Search FAQs'), { target: { value: 'Early check-in possible?' } });
    fireEvent.change(screen.getByTestId('webchat-visitor-name'), { target: { value: 'Karan' } });
    fireEvent.change(screen.getByTestId('webchat-visitor-phone'), { target: { value: '+919876500001' } });
    fireEvent.change(screen.getByTestId('webchat-visitor-email'), { target: { value: 'karan@visitor.in' } });

    expect(screen.getByTestId('webchat-retention-note')).toHaveTextContent('90 days');

    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();

    const postCall = fetchMock.mock.calls.find(([u, init]) => String(u).includes('/api/public/chat') && init?.method === 'POST');
    expect(postCall).toBeTruthy();
    const sentBody = JSON.parse(String(postCall?.[1]?.body));
    expect(sentBody.message).toBe('Early check-in possible?');
    expect(sentBody.visitorName).toBe('Karan');
    expect(sentBody.visitorPhone).toBe('+919876500001');
    expect(sentBody.visitorEmail).toBe('karan@visitor.in');
    expect(sentBody.sessionId).toBeTruthy();

    expect(screen.getByTestId('webchat-thread-messages')).toHaveTextContent('Yes Karan, 11 AM works!');
  });

  function stubChat(opts: { faqs: Array<{ q: string; a: string }>; sessionMessages: Array<Record<string, unknown>> }) {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/faq')) return { ok: true, status: 200, json: async () => opts.faqs };
      if (url.includes('/api/public/chat/session/')) {
        return { ok: true, status: 200, json: async () => ({ sessionId: 'web:abc', messages: opts.sessionMessages }) };
      }
      if (url.includes('/api/public/chat') && init?.method === 'POST') {
        return { ok: true, status: 200, json: async () => ({ reply: 'Thanks, the host will reply.', sessionId: 'web:abc' }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('OMNI-083: a listing with no FAQs still shows the message form and sends', async () => {
    const fetchMock = stubChat({ faqs: [], sessionMessages: [] });
    render(<GuestAssistant listingId={42} tenantId={1} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    fireEvent.change(screen.getByTestId('webchat-message'), { target: { value: 'Is early check-in possible?' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();
    const post = fetchMock.mock.calls.find(([u, init]) => String(u).includes('/api/public/chat') && init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body)).message).toBe('Is early check-in possible?');
  });

  it('OMNI-083: after close and reopen the host reply is shown again, from this tab only by default', async () => {
    stubChat({
      faqs: [],
      sessionMessages: [
        { id: 1, direction: 'inbound', senderName: 'You', body: 'Early check-in?', sentAtUtc: '2026-12-07T09:00:00Z' },
        { id: 2, direction: 'outbound', senderName: 'Host', body: 'Yes, 11 AM works.', sentAtUtc: '2026-12-07T09:02:00Z' },
      ],
    });
    render(<GuestAssistant listingId={42} tenantId={1} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    fireEvent.change(screen.getByTestId('webchat-message'), { target: { value: 'Early check-in?' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();
    expect(window.sessionStorage.getItem('atlas_webchat_session_42')).toBe('web:abc');
    expect(window.localStorage.getItem('atlas_webchat_session_42')).toBeNull();

    fireEvent.click(screen.getByLabelText('Close FAQ panel'));
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    expect(screen.getByTestId('webchat-thread-messages')).toHaveTextContent('Yes, 11 AM works.');
  });

  it('OMNI-083: keep-on-device moves the id to localStorage with a date; "Not you?" wipes it and the contact fields', async () => {
    stubChat({ faqs: [], sessionMessages: [] });
    render(<GuestAssistant listingId={42} tenantId={1} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    fireEvent.click(screen.getByTestId('webchat-keep-device'));
    fireEvent.change(screen.getByTestId('webchat-visitor-name'), { target: { value: 'Karan' } });
    fireEvent.change(screen.getByTestId('webchat-message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();
    const kept = JSON.parse(String(window.localStorage.getItem('atlas_webchat_session_42')));
    expect(kept.id).toBe('web:abc');
    expect(typeof kept.savedAt).toBe('number');
    expect(window.sessionStorage.getItem('atlas_webchat_session_42')).toBeNull();

    fireEvent.click(screen.getByTestId('webchat-new-chat'));
    await settle();
    expect(window.localStorage.getItem('atlas_webchat_session_42')).toBeNull();
    expect((screen.getByTestId('webchat-visitor-name') as HTMLInputElement).value).toBe('');
    expect(screen.queryByTestId('webchat-thread-messages')).toBeNull();
  });

  it('OMNI-083: a kept chat older than 14 days is deleted when read', async () => {
    window.localStorage.setItem('atlas_webchat_session_42', JSON.stringify({ id: 'web:old', savedAt: Date.now() - 15 * 24 * 60 * 60 * 1000 }));
    const fetchMock = stubChat({ faqs: [], sessionMessages: [] });
    render(<GuestAssistant listingId={42} tenantId={1} />);
    await settle();
    expect(window.localStorage.getItem('atlas_webchat_session_42')).toBeNull();
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/public/chat/session/'))).toBe(false);
  });
});
