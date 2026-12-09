import { act, fireEvent, render, screen } from '@testing-library/react';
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

  /** A listing with no FAQs, and a server that holds the thread until the host answers it. */
  function stubChat() {
    const thread: Array<{ id: number; direction: string; senderName: string; body: string; sentAtUtc: string }> = [];
    const say = (direction: string, senderName: string, body: string) =>
      thread.push({ id: thread.length + 1, direction, senderName, body, sentAtUtc: `2026-12-09T09:0${thread.length}:00Z` });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/faq')) return { ok: true, status: 200, json: async () => [] };
      if (url.includes('/api/public/chat/session/')) {
        return thread.length
          ? { ok: true, status: 200, json: async () => ({ messages: [...thread] }) }
          : { ok: false, status: 404, json: async () => ({}) };
      }
      const { message, sessionId } = JSON.parse(String(init?.body)) as { message: string; sessionId: string };
      say('inbound', 'Visitor', message);
      return {
        ok: true,
        status: 200,
        json: async () => ({ reply: 'The host has your message.', sessionId: `web:${sessionId}`, retentionNote: 'Kept 90 days.' }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    return { fetchMock, say };
  }

  const sessionGets = (fetchMock: ReturnType<typeof stubChat>['fetchMock']) =>
    fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/public/chat/session/'));

  async function openAndSend(text: string) {
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: text } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();
  }

  it('OMNI-083: offers the message form on a listing with no FAQs, without asking the server for a chat that never started', async () => {
    const { fetchMock } = stubChat();
    render(<GuestAssistant listingId={42} />);
    await settle();

    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();

    expect(screen.getByRole('heading', { name: 'Message the host' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Search FAQs')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Your message')).toBeInTheDocument();
    expect(screen.getByTestId('webchat-send-btn')).toBeDisabled();
    expect(sessionGets(fetchMock)).toHaveLength(0);
    expect(window.localStorage.getItem('atlas_webchat_session_42')).toBeNull();
    expect(window.sessionStorage.getItem('atlas_webchat_session_42')).toBeNull();
  });

  it('OMNI-083: keeping the chat is OFF by default: it stays in this tab only, never in localStorage', async () => {
    const { fetchMock, say } = stubChat();
    const first = render(<GuestAssistant listingId={42} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    expect(screen.getByTestId('webchat-keep-on-device')).not.toBeChecked();
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Is there a cot for a baby?' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();

    const sent = JSON.parse(String(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body));
    expect(sent.sessionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(window.sessionStorage.getItem('atlas_webchat_session_42')).toBe(`web:${sent.sessionId}`);
    expect(window.localStorage.getItem('atlas_webchat_session_42')).toBeNull();
    expect(screen.getByTestId('webchat-retention-note')).toHaveTextContent('Kept 90 days.');
    expect(screen.getByLabelText('Your message')).toHaveValue('');

    // Same tab, page loaded again: the thread is back.
    first.unmount();
    say('outbound', 'Host', 'Yes, we can put one in the room.');
    const again = render(<GuestAssistant listingId={42} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    expect(screen.getByTestId('webchat-thread-messages')).toHaveTextContent('Yes, we can put one in the room.');

    // A new browser session (tab closed, or the next person): nothing is found.
    again.unmount();
    window.sessionStorage.clear();
    render(<GuestAssistant listingId={42} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    expect(screen.queryByTestId('webchat-thread-messages')).not.toBeInTheDocument();
  });

  it('OMNI-083: ticking "keep on this device" saves it in localStorage with a saved-at time, and the thread returns', async () => {
    const { say } = stubChat();
    const first = render(<GuestAssistant listingId={42} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    fireEvent.click(screen.getByTestId('webchat-keep-on-device'));
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Parking?' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();

    const kept = JSON.parse(String(window.localStorage.getItem('atlas_webchat_session_42')));
    expect(kept.id).toMatch(/^web:[0-9a-f]{8}-/);
    expect(Math.abs(Date.now() - kept.savedAt)).toBeLessThan(60_000);
    expect(window.sessionStorage.getItem('atlas_webchat_session_42')).toBeNull();

    first.unmount();
    window.sessionStorage.clear();
    say('outbound', 'Host', 'Free on site.');
    render(<GuestAssistant listingId={42} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    expect(screen.getByTestId('webchat-thread-messages')).toHaveTextContent('Free on site.');
    expect(screen.getByTestId('webchat-keep-on-device')).toBeChecked();
  });

  it('OMNI-083: a chat kept for more than 14 days is forgotten, and un-ticking moves it back to this tab only', async () => {
    const { fetchMock, say } = stubChat();
    say('inbound', 'Karan', 'Old question');
    window.localStorage.setItem(
      'atlas_webchat_session_42',
      JSON.stringify({ id: 'web:old', savedAt: Date.now() - 15 * 24 * 60 * 60 * 1000 }),
    );
    const view = render(<GuestAssistant listingId={42} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    expect(sessionGets(fetchMock)).toHaveLength(0);
    expect(screen.queryByTestId('webchat-thread-messages')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('atlas_webchat_session_42')).toBeNull();
    view.unmount();

    window.localStorage.setItem('atlas_webchat_session_42', JSON.stringify({ id: 'web:fresh', savedAt: Date.now() - 13 * 24 * 60 * 60 * 1000 }));
    render(<GuestAssistant listingId={42} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    expect(screen.getByTestId('webchat-thread-messages')).toHaveTextContent('Old question');
    fireEvent.click(screen.getByTestId('webchat-keep-on-device'));
    expect(window.localStorage.getItem('atlas_webchat_session_42')).toBeNull();
    expect(window.sessionStorage.getItem('atlas_webchat_session_42')).toBe('web:fresh');
  });

  it('OMNI-083: "Not you? Start a new chat" forgets the stored chat, messages, name, phone and email, and the next message gets a new id', async () => {
    const { fetchMock } = stubChat();
    render(<GuestAssistant listingId={42} />);
    await settle();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    await settle();
    expect(screen.queryByTestId('webchat-new-chat-btn')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('webchat-keep-on-device'));
    fireEvent.change(screen.getByTestId('webchat-visitor-name'), { target: { value: 'Karan' } });
    fireEvent.change(screen.getByTestId('webchat-visitor-phone'), { target: { value: '+919876500001' } });
    fireEvent.change(screen.getByTestId('webchat-visitor-email'), { target: { value: 'karan@visitor.in' } });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'First chat' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();
    const firstId = JSON.parse(String(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body)).sessionId;
    expect(screen.getByTestId('webchat-thread-messages')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('webchat-new-chat-btn'));
    await settle();

    expect(window.localStorage.getItem('atlas_webchat_session_42')).toBeNull();
    expect(window.sessionStorage.getItem('atlas_webchat_session_42')).toBeNull();
    expect(screen.queryByTestId('webchat-thread-messages')).not.toBeInTheDocument();
    expect(screen.getByTestId('webchat-visitor-name')).toHaveValue('');
    expect(screen.getByTestId('webchat-visitor-phone')).toHaveValue('');
    expect(screen.getByTestId('webchat-visitor-email')).toHaveValue('');
    expect(screen.getByLabelText('Your message')).toHaveValue('');
    expect(screen.getByTestId('webchat-keep-on-device')).not.toBeChecked();
    expect(screen.queryByTestId('webchat-new-chat-btn')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: 'Second person' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();
    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => JSON.parse(String(init?.body)));
    expect(posts[1].sessionId).not.toBe(firstId);
    expect(posts[1].visitorName).toBeUndefined();
    expect(posts[1].visitorPhone).toBeUndefined();
    expect(posts[1].visitorEmail).toBeUndefined();
  });

  it('OMNI-083: keeps polling while open, and never carries one listing\'s chat over to another', async () => {
    vi.useFakeTimers();
    try {
      const { say } = stubChat();
      const view = render(<GuestAssistant listingId={42} />);
      await settle();
      await openAndSend('Parking?');
      say('outbound', 'Host', 'Free on site.');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(screen.getByTestId('webchat-thread-messages')).toHaveTextContent('Free on site.');

      view.rerender(<GuestAssistant listingId={43} />);
      await settle();
      expect(screen.queryByTestId('webchat-thread-messages')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('OMNI-083: says so and keeps the words when a message cannot be sent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input).includes('/faq')
          ? { ok: true, status: 200, json: async () => [] }
          : { ok: false, status: 429, json: async () => ({}) },
      ),
    );
    render(<GuestAssistant listingId={42} />);
    await settle();
    await openAndSend('Anyone there?');

    expect(screen.getByRole('alert')).toHaveTextContent('could not be sent');
    expect(screen.getByLabelText('Your message')).toHaveValue('Anyone there?');
  });
});
