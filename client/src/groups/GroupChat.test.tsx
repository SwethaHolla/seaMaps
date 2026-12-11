import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeUser, renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { GroupChat } from './GroupChat';

const CREATED_AT = '2026-01-01T12:00:00.000Z';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('GroupChat', () => {
  it('loads messages and shows who has seen my latest message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith('/api/groups/11/messages') && (init?.method ?? 'GET') === 'GET') {
          return jsonResponse(200, {
            messages: [
              { id: 5, senderId: 1, senderName: 'Demo Crew', body: 'Hi crew', createdAt: CREATED_AT },
            ],
            readers: [
              { userId: 1, name: 'Demo Crew', lastReadMessageId: 5 },
              { userId: 2, name: 'Priya', lastReadMessageId: 5 },
              { userId: 3, name: 'Sam', lastReadMessageId: null },
            ],
            hasMore: false,
          });
        }
        if (url === '/api/groups/11/read') {
          return jsonResponse(204, null);
        }
        return jsonResponse(500, { error: `Unexpected request: ${url}` });
      }),
    );

    renderWithAuth(<GroupChat groupId={11} />, {
      user: makeUser({ id: 1, name: 'Demo Crew' }),
    });

    expect(await screen.findByText('Hi crew')).toBeInTheDocument();
    expect(screen.getByText('Seen by Priya')).toBeInTheDocument();
  });

  it('sends optimistically and can retry a failed message', async () => {
    const user = userEvent.setup();
    let postAttempts = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        if (url.startsWith('/api/groups/11/messages') && method === 'GET') {
          return jsonResponse(200, { messages: [], readers: [], hasMore: false });
        }
        if (url === '/api/groups/11/messages' && method === 'POST') {
          postAttempts += 1;
          if (postAttempts === 1) {
            throw new Error('offline');
          }
          return jsonResponse(201, {
            message: {
              id: 9,
              senderId: 1,
              senderName: 'Demo Crew',
              body: 'Hello',
              createdAt: CREATED_AT,
            },
          });
        }
        if (url === '/api/groups/11/read') {
          return jsonResponse(204, null);
        }
        return jsonResponse(500, { error: `Unexpected request: ${method} ${url}` });
      }),
    );

    renderWithAuth(<GroupChat groupId={11} />, {
      user: makeUser({ id: 1, name: 'Demo Crew' }),
    });

    const textarea = await screen.findByLabelText('Message the group');
    await user.type(textarea, 'Hello{Enter}');

    expect(screen.getByText('Hello')).toBeInTheDocument();

    expect(await screen.findByText(/Not sent/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() =>
      expect(screen.queryByText(/Not sent/)).not.toBeInTheDocument(),
    );
    expect(postAttempts).toBe(2);
    expect(screen.getAllByText('Hello')).toHaveLength(1);
  });

  it('does not poll while the tab is hidden', async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });

    let messageCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.startsWith('/api/groups/11/messages') && (init?.method ?? 'GET') === 'GET') {
          messageCalls += 1;
          return jsonResponse(200, { messages: [], readers: [], hasMore: false });
        }
        return jsonResponse(500, { error: `Unexpected request: ${url}` });
      }),
    );

    renderWithAuth(<GroupChat groupId={11} />, {
      user: makeUser({ id: 1, name: 'Demo Crew' }),
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(messageCalls).toBe(1);

    await act(async () => {
      vi.advanceTimersByTime(10_000);
      await Promise.resolve();
    });
    expect(messageCalls).toBe(1);

    Reflect.deleteProperty(document, 'visibilityState');
  });
});
