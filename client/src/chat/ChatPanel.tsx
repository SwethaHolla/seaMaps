import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getPorts, sendChatMessage } from '../api/resources';
import type { ChatPlaceReference, ChatTurn } from '../api/types';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { useAsyncData } from '../hooks/useAsyncData';
import { useChat } from './context';
import { ReplyText } from './ReplyText';

const STARTER_PROMPTS = [
  'Coffee near the port',
  'Something to see in 3 hours',
  'Cheap dinner for a group',
];

const MAX_MESSAGES = 6;
const MAX_INPUT_LENGTH = 500;

interface ChatMessage {
  id: number;
  role: 'user' | 'model';
  text: string;
  places: ChatPlaceReference[];
}

function parsePlaceId(pathname: string): number | undefined {
  const match = pathname.match(/^\/places\/(\d+)(?:\/|$)/);
  if (!match) {
    return undefined;
  }
  const id = Number(match[1]);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

function chatErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return 'Assistant limit reached. Try again later.';
    }
    if (error.status === 503) {
      return 'Assistant unavailable, try again later.';
    }
    return error.message;
  }
  return 'Something went wrong. Try again.';
}

export function ChatPanel() {
  const { user } = useAuth();
  const { isOpen, placeId, openChat, closeChat } = useChat();
  const location = useLocation();
  const ports = useAsyncData(() => getPorts(), []);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextId = useRef(0);

  const portName =
    ports.status === 'success' && user?.nextPortId != null
      ? ports.data.find((port) => port.id === user.nextPortId)?.name
      : undefined;

  async function sendMessage(rawText: string) {
    const text = rawText.trim();
    if (text.length === 0 || sending) {
      return;
    }

    const history: ChatTurn[] = messages
      .slice(-MAX_MESSAGES)
      .map(({ role, text: historyText }) => ({ role, text: historyText }));
    const requestPlaceId = parsePlaceId(location.pathname) ?? placeId ?? undefined;

    setError(null);
    setInput('');
    setSending(true);

    const userMessage: ChatMessage = { id: nextId.current++, role: 'user', text, places: [] };
    setMessages((prev) => [...prev, userMessage].slice(-MAX_MESSAGES));

    try {
      const response = await sendChatMessage({
        message: text,
        history,
        ...(requestPlaceId !== undefined ? { placeId: requestPlaceId } : {}),
      });
      const replyMessage: ChatMessage = {
        id: nextId.current++,
        role: 'model',
        text: response.reply,
        places: response.places,
      };
      setMessages((prev) => [...prev, replyMessage].slice(-MAX_MESSAGES));
    } catch (err) {
      setError(chatErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  if (!isOpen) {
    return (
      <>
        <aside className="hidden w-80 shrink-0 sm:block">
          <div className="sticky top-20 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <h2 className="text-sm font-semibold text-slate-200">Shore assistant</h2>
            <p className="mt-2 text-sm text-slate-400">
              Ask about cafes, restaurants and things to do near your next port.
            </p>
            {portName && <p className="mt-1 text-xs text-slate-500">Near {portName}</p>}
            <button
              type="button"
              onClick={() => openChat()}
              className="mt-3 rounded-lg bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
            >
              Open assistant
            </button>
          </div>
        </aside>

        <button
          type="button"
          onClick={() => openChat()}
          className="fixed bottom-20 right-4 z-40 rounded-full bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 shadow-lg transition hover:bg-cyan-300 sm:hidden"
        >
          Shore assistant
        </button>
      </>
    );
  }

  return (
    <aside
      aria-label="Chat panel"
      className="fixed inset-x-3 bottom-20 z-40 flex max-h-[70vh] flex-col rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-xl sm:sticky sm:inset-x-auto sm:bottom-auto sm:top-20 sm:z-auto sm:max-h-[calc(100vh-6rem)] sm:w-80 sm:shrink-0 sm:border-slate-800 sm:bg-slate-900/60"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-200">Shore assistant</h2>
          {portName && <p className="text-xs text-slate-500">Near {portName}</p>}
        </div>
        <button
          type="button"
          onClick={closeChat}
          aria-label="Collapse chat"
          className="rounded-lg border border-slate-700 px-2 py-1 text-xs font-medium text-slate-300 transition hover:text-slate-100"
        >
          Close
        </button>
      </div>

      <div className="mt-3 flex-1 space-y-3 overflow-y-auto">
        {messages.length === 0 && (
          <div className="space-y-2">
            <p className="text-sm text-slate-400">
              Ask about cafes, restaurants and things to do near your next port.
            </p>
            <div className="flex flex-col items-start gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  disabled={sending}
                  className="rounded-full border border-slate-700 px-3 py-1.5 text-left text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-slate-100 disabled:opacity-60"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            className={
              message.role === 'user'
                ? 'ml-auto max-w-[85%] rounded-xl bg-cyan-400/15 px-3 py-2 text-sm text-slate-100'
                : 'mr-auto max-w-[85%] rounded-xl bg-slate-800 px-3 py-2 text-sm text-slate-200'
            }
          >
            {message.role === 'model' ? (
              <ReplyText text={message.text} places={message.places} />
            ) : (
              <span className="whitespace-pre-wrap">{message.text}</span>
            )}
          </div>
        ))}

        {sending && (
          <p role="status" className="text-xs text-slate-400">
            Assistant is typing…
          </p>
        )}
      </div>

      {error && (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-3 flex items-end gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Message the assistant
        </label>
        <textarea
          id="chat-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          maxLength={MAX_INPUT_LENGTH}
          rows={2}
          placeholder="Ask about shore leave…"
          className="min-w-0 flex-1 resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
        />
        <button
          type="submit"
          disabled={sending || input.trim().length === 0}
          className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60"
        >
          Send
        </button>
      </form>
    </aside>
  );
}
