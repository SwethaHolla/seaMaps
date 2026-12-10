import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatRequest, Port } from '../api/types';
import { makeUser, renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { ChatPanel } from './ChatPanel';
import { useChat } from './context';

const PORTS: Port[] = [
  { id: 1, name: 'Rotterdam', country: 'Netherlands', lat: 51.9, lng: 4.4 },
];

type FetchMock = ReturnType<typeof vi.fn>;

function stubFetch(chatHandler: (body: ChatRequest) => Promise<Response>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/ports') {
      return jsonResponse(200, { ports: PORTS });
    }
    if (url === '/api/chat' && init?.method === 'POST') {
      const body = init.body ? (JSON.parse(String(init.body)) as ChatRequest) : null;
      return chatHandler(body as ChatRequest);
    }
    return jsonResponse(500, { error: `Unexpected request: ${url}` });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function chatBodies(fetchMock: FetchMock): ChatRequest[] {
  return fetchMock.mock.calls
    .filter(
      (call) =>
        String(call[0]) === '/api/chat' &&
        (call[1] as RequestInit | undefined)?.method === 'POST',
    )
    .map((call) => JSON.parse(String((call[1] as RequestInit | undefined)?.body)) as ChatRequest);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ChatPanel', () => {
  it('opens from the layout, shows the port and starter prompts, and links places in replies', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(async () =>
      jsonResponse(200, {
        reply: 'Try Near Cafe for coffee.',
        places: [{ id: 5, name: 'Near Cafe', category: 'cafe' }],
      }),
    );

    renderWithAuth(<ChatPanel />, { user: makeUser({ nextPortId: 1 }), route: '/' });

    expect(screen.getByText(/Ask about cafes/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open assistant' }));

    expect(await screen.findByText('Near Rotterdam')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Coffee near the port' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Something to see in 3 hours' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cheap dinner for a group' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Coffee near the port' }));

    expect(await screen.findByRole('link', { name: 'Near Cafe' })).toHaveAttribute(
      'href',
      '/places/5',
    );
    expect(chatBodies(fetchMock)[0]).toMatchObject({
      message: 'Coffee near the port',
      history: [],
    });
    expect(chatBodies(fetchMock)[0].placeId).toBeUndefined();
  });

  it('sends the place from the place page and keeps prior turns in history', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(async (body) =>
      jsonResponse(200, { reply: `Reply to ${body.message}`, places: [] }),
    );

    renderWithAuth(<ChatPanel />, { user: makeUser({ nextPortId: 1 }), route: '/places/5' });
    await user.click(screen.getByRole('button', { name: 'Open assistant' }));

    const textarea = screen.getByRole('textbox', { name: 'Message the assistant' });
    expect(textarea).toHaveAttribute('maxLength', '500');

    await user.type(textarea, 'What is here?');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Reply to What is here?')).toBeInTheDocument();

    await user.type(textarea, 'Any coffee?');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Reply to Any coffee?')).toBeInTheDocument();

    const bodies = chatBodies(fetchMock);
    expect(bodies[0]).toMatchObject({ message: 'What is here?', placeId: 5, history: [] });
    expect(bodies[1].message).toBe('Any coffee?');
    expect(bodies[1].placeId).toBe(5);
    expect(bodies[1].history).toEqual([
      { role: 'user', text: 'What is here?' },
      { role: 'model', text: 'Reply to What is here?' },
    ]);
  });

  it('caps chat history to the most recent six messages', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(async (body) =>
      jsonResponse(200, { reply: `Reply to ${body.message}`, places: [] }),
    );

    renderWithAuth(<ChatPanel />, { user: makeUser({ nextPortId: 1 }), route: '/' });
    await user.click(screen.getByRole('button', { name: 'Open assistant' }));

    const textarea = screen.getByRole('textbox', { name: 'Message the assistant' });
    for (let index = 0; index < 4; index += 1) {
      await user.type(textarea, `Q${index}`);
      await user.click(screen.getByRole('button', { name: 'Send' }));
      expect(await screen.findByText(`Reply to Q${index}`)).toBeInTheDocument();
    }

    await user.type(textarea, 'Q4');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Reply to Q4')).toBeInTheDocument();

    const last = chatBodies(fetchMock).at(-1);
    expect(last?.message).toBe('Q4');
    expect(last?.history).toHaveLength(6);
  });

  it('shows a typing indicator while waiting for a reply', async () => {
    const user = userEvent.setup();
    let resolveReply!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolveReply = resolve;
    });
    stubFetch(() => pending);

    renderWithAuth(<ChatPanel />, { user: makeUser({ nextPortId: 1 }), route: '/' });
    await user.click(screen.getByRole('button', { name: 'Open assistant' }));
    await user.click(screen.getByRole('button', { name: 'Coffee near the port' }));

    expect(screen.getByRole('status')).toHaveTextContent('Assistant is typing');

    resolveReply(jsonResponse(200, { reply: 'All set.', places: [] }));

    expect(await screen.findByText('All set.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows a clear message when the assistant rate limit is hit', async () => {
    const user = userEvent.setup();
    stubFetch(async () => jsonResponse(429, { error: 'Too many requests' }));

    renderWithAuth(<ChatPanel />, { user: makeUser({ nextPortId: 1 }), route: '/' });
    await user.click(screen.getByRole('button', { name: 'Open assistant' }));
    await user.click(screen.getByRole('button', { name: 'Coffee near the port' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Assistant limit reached. Try again later.',
    );
  });

  it('shows a clear message when the assistant is unavailable', async () => {
    const user = userEvent.setup();
    stubFetch(async () =>
      jsonResponse(503, { error: 'Assistant unavailable, try again later' }),
    );

    renderWithAuth(<ChatPanel />, { user: makeUser({ nextPortId: 1 }), route: '/' });
    await user.click(screen.getByRole('button', { name: 'Open assistant' }));
    await user.click(screen.getByRole('button', { name: 'Coffee near the port' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Assistant unavailable, try again later',
    );
  });

  it('uses a place opened from elsewhere and collapses back to the teaser', async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(async () => jsonResponse(200, { reply: 'Okay.', places: [] }));

    function Opener() {
      const { openChat } = useChat();
      return (
        <button type="button" onClick={() => openChat(9)}>
          Open place chat
        </button>
      );
    }

    renderWithAuth(
      <>
        <Opener />
        <ChatPanel />
      </>,
      { user: makeUser({ nextPortId: 1 }), route: '/' },
    );

    await user.click(screen.getByRole('button', { name: 'Open place chat' }));

    const textarea = screen.getByRole('textbox', { name: 'Message the assistant' });
    await user.type(textarea, 'Tell me about this');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Okay.')).toBeInTheDocument();
    expect(chatBodies(fetchMock)[0].placeId).toBe(9);

    await user.click(screen.getByRole('button', { name: 'Collapse chat' }));
    expect(screen.getByText(/Ask about cafes/i)).toBeInTheDocument();
  });
});
