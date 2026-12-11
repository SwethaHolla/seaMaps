import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { ApiError } from '../api/client';
import { getGroupMessages, markGroupRead, sendGroupMessage } from '../api/resources';
import type { GroupMessage, MessageReader } from '../api/types';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { Skeleton } from '../components/Skeleton';
import { formatLocalTime } from '../lib/datetime';
import { formatSeenBy } from '../lib/read-receipts';

const PAGE_SIZE = 50;
const POLL_INTERVAL_MS = 4_000;
const RECONNECT_INTERVAL_MS = 60_000;
const MAX_BODY_LENGTH = 1_000;
const NEAR_BOTTOM_PX = 80;
const GROUP_WINDOW_MS = 5 * 60_000;
const READ_DEBOUNCE_MS = 1_000;

type PendingState = 'sending' | 'failed';

interface PendingMessage {
  key: string;
  body: string;
  createdAt: string;
  state: PendingState;
}

type Item =
  | { key: string; kind: 'server'; message: GroupMessage }
  | { key: string; kind: 'pending'; pending: PendingMessage };

function mergeMessages(current: GroupMessage[], incoming: GroupMessage[]): GroupMessage[] {
  if (incoming.length === 0) {
    return current;
  }
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) {
    byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

function itemSenderId(item: Item, currentUserId: number | undefined): number {
  return item.kind === 'server' ? item.message.senderId : (currentUserId ?? -1);
}

function itemCreatedAt(item: Item): string {
  return item.kind === 'server' ? item.message.createdAt : item.pending.createdAt;
}

export function GroupChat({ groupId }: { groupId: number }) {
  const { user } = useAuth();

  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [readers, setReaders] = useState<MessageReader[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [visible, setVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
  );
  const [atBottom, setAtBottom] = useState(true);
  const [showNew, setShowNew] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const newestIdRef = useRef<number | null>(null);
  const lastMarkedRef = useRef(0);
  const atBottomRef = useRef(true);
  const restoreScrollRef = useRef<{ height: number; top: number } | null>(null);
  const pendingKeyRef = useRef(0);
  const sendingRef = useRef(false);

  useEffect(() => {
    const update = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setMessages([]);
    setPending([]);
    setReaders([]);
    setHasMore(false);
    setShowNew(false);
    atBottomRef.current = true;
    setAtBottom(true);
    newestIdRef.current = null;
    lastMarkedRef.current = 0;

    getGroupMessages(groupId, { limit: PAGE_SIZE })
      .then((page) => {
        if (!active) {
          return;
        }
        setMessages(page.messages);
        setReaders(page.readers);
        setHasMore(page.hasMore);
        newestIdRef.current = page.messages.length
          ? page.messages[page.messages.length - 1].id
          : null;
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }
        setLoadError(err instanceof ApiError ? err.message : 'Could not load messages.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [groupId]);

  const isNearBottom = useCallback(() => {
    const element = scrollRef.current;
    if (!element) {
      return true;
    }
    return element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX;
  }, []);

  function handleScroll() {
    const near = isNearBottom();
    atBottomRef.current = near;
    setAtBottom(near);
    if (near) {
      setShowNew(false);
    }
  }

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) {
      return;
    }
    const restore = restoreScrollRef.current;
    if (restore) {
      restoreScrollRef.current = null;
      element.scrollTop = element.scrollHeight - restore.height + restore.top;
      return;
    }
    if (atBottomRef.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [messages, pending]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    let cancelled = false;
    let timer: number | undefined;
    let failures = 0;

    const poll = async () => {
      try {
        const after = newestIdRef.current;
        const page = after
          ? await getGroupMessages(groupId, { after })
          : await getGroupMessages(groupId, { limit: PAGE_SIZE });
        if (cancelled) {
          return;
        }
        failures = 0;
        setReconnecting(false);
        setReaders(page.readers);

        if (page.messages.length > 0) {
          const wasAtBottom = atBottomRef.current;
          setMessages((current) => mergeMessages(current, page.messages));
          const newest = page.messages[page.messages.length - 1].id;
          newestIdRef.current = Math.max(newestIdRef.current ?? 0, newest);
          if (!wasAtBottom) {
            setShowNew(true);
          }
        }
      } catch {
        if (cancelled) {
          return;
        }
        failures += 1;
        if (failures >= 3) {
          setReconnecting(true);
        }
      }

      if (!cancelled) {
        timer = window.setTimeout(
          poll,
          failures >= 3 ? RECONNECT_INTERVAL_MS : POLL_INTERVAL_MS,
        );
      }
    };

    timer = window.setTimeout(poll, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [groupId, visible]);

  useEffect(() => {
    if (!visible || !atBottom) {
      return;
    }
    const newest = newestIdRef.current;
    if (newest === null || newest <= lastMarkedRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      markGroupRead(groupId, newest)
        .then(() => {
          lastMarkedRef.current = newest;
        })
        .catch(() => undefined);
    }, READ_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [groupId, visible, atBottom, messages]);

  const deliver = useCallback(
    async (body: string, key: string) => {
      sendingRef.current = true;
      setSending(true);
      setPending((current) =>
        current.map((message) =>
          message.key === key ? { ...message, state: 'sending' } : message,
        ),
      );

      try {
        const saved = await sendGroupMessage(groupId, body);
        setPending((current) => current.filter((message) => message.key !== key));
        setMessages((current) => mergeMessages(current, [saved]));
        newestIdRef.current = Math.max(newestIdRef.current ?? 0, saved.id);
        atBottomRef.current = true;
        setAtBottom(true);
        setShowNew(false);
      } catch {
        setPending((current) =>
          current.map((message) =>
            message.key === key ? { ...message, state: 'failed' } : message,
          ),
        );
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [groupId],
  );

  function handleSend() {
    const body = draft.trim();
    if (!body || sendingRef.current) {
      return;
    }

    const key = `local-${pendingKeyRef.current++}`;
    setPending((current) => [
      ...current,
      { key, body, createdAt: new Date().toISOString(), state: 'sending' },
    ]);
    setDraft('');
    atBottomRef.current = true;
    setAtBottom(true);
    setShowNew(false);
    void deliver(body, key);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  }

  function handleRetry(item: PendingMessage) {
    if (sendingRef.current) {
      return;
    }
    void deliver(item.body, item.key);
  }

  async function handleLoadOlder() {
    const first = messages[0];
    if (!first || loadingOlder) {
      return;
    }
    const element = scrollRef.current;
    const height = element?.scrollHeight ?? 0;
    const top = element?.scrollTop ?? 0;

    setLoadingOlder(true);
    try {
      const page = await getGroupMessages(groupId, { before: first.id, limit: PAGE_SIZE });
      if (page.messages.length > 0) {
        restoreScrollRef.current = { height, top };
        setMessages((current) => mergeMessages(current, page.messages));
      }
      setHasMore(page.hasMore);
    } catch {
      // Leave the existing history in place; the button stays available.
    } finally {
      setLoadingOlder(false);
    }
  }

  function scrollToBottom() {
    const element = scrollRef.current;
    if (element) {
      element.scrollTop = element.scrollHeight;
    }
    atBottomRef.current = true;
    setAtBottom(true);
    setShowNew(false);
  }

  const items: Item[] = [
    ...messages.map<Item>((message) => ({ key: `s-${message.id}`, kind: 'server', message })),
    ...pending.map<Item>((message) => ({ key: message.key, kind: 'pending', pending: message })),
  ];

  const others = readers.filter((reader) => reader.userId !== user?.id);
  const lastOwn = [...messages].reverse().find((message) => message.senderId === user?.id);
  const seenNames = lastOwn
    ? others
        .filter(
          (reader) =>
            reader.lastReadMessageId !== null && reader.lastReadMessageId >= lastOwn.id,
        )
        .map((reader) => reader.name)
    : [];
  const seenText = lastOwn ? formatSeenBy(seenNames, others.length) : '';

  if (loading) {
    return (
      <section aria-label="Group chat" className="space-y-3">
        <Skeleton className="h-16 w-2/3" />
        <Skeleton className="ml-auto h-16 w-1/2" />
        <Skeleton className="h-16 w-2/3" />
      </section>
    );
  }

  if (loadError) {
    return <ErrorNotice message={loadError} />;
  }

  return (
    <section aria-label="Group chat" className="space-y-3">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative max-h-[60vh] min-h-[18rem] space-y-2 overflow-y-auto rounded-2xl border border-slate-800 bg-slate-900/60 p-4"
      >
        {hasMore && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => void handleLoadOlder()}
              disabled={loadingOlder}
              className="rounded-full border border-slate-700 px-3 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-slate-100 disabled:opacity-60"
            >
              {loadingOlder ? 'Loading…' : 'Load older messages'}
            </button>
          </div>
        )}

        {items.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-400">
            No messages yet. Say hello to your crew.
          </p>
        )}

        {items.map((item, index) => {
          const senderId = itemSenderId(item, user?.id);
          const mine = senderId === user?.id;
          const createdAt = itemCreatedAt(item);
          const previous = items[index - 1];
          const previousSenderId = previous ? itemSenderId(previous, user?.id) : null;
          const previousCreatedAt = previous ? Date.parse(itemCreatedAt(previous)) : null;
          const currentCreatedAt = Date.parse(createdAt);
          const sameSender = previousSenderId === senderId;
          const closeInTime =
            previousCreatedAt !== null && currentCreatedAt - previousCreatedAt < GROUP_WINDOW_MS;
          const showHeader = !sameSender || !closeInTime;
          const pendingState = item.kind === 'pending' ? item.pending.state : 'sent';
          const body = item.kind === 'server' ? item.message.body : item.pending.body;
          const senderName = item.kind === 'server' ? item.message.senderName : (user?.name ?? '');
          const isLastOwnServer = item.kind === 'server' && item.message.id === lastOwn?.id;

          return (
            <div key={item.key} className={mine ? 'flex justify-end' : 'flex justify-start'}>
              <div className={`max-w-[85%] ${mine ? 'items-end text-right' : 'items-start'}`}>
                {showHeader && (
                  <div
                    className={`mb-1 flex items-baseline gap-2 text-xs text-slate-500 ${
                      mine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {!mine && <span className="font-medium text-slate-400">{senderName}</span>}
                    <time dateTime={createdAt}>{formatLocalTime(createdAt)}</time>
                  </div>
                )}

                <div
                  className={[
                    'inline-block rounded-xl px-3 py-2 text-sm',
                    mine ? 'bg-cyan-400/15 text-slate-100' : 'bg-slate-800 text-slate-200',
                    pendingState === 'failed' ? 'border border-rose-500/50' : '',
                  ].join(' ')}
                >
                  <span className="whitespace-pre-wrap break-words">{body}</span>
                </div>

                {item.kind === 'pending' && item.pending.state === 'failed' && (
                  <p className="mt-1 text-xs text-rose-300">
                    Not sent ·{' '}
                    <button
                      type="button"
                      onClick={() => handleRetry(item.pending)}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      Retry
                    </button>
                  </p>
                )}

                {isLastOwnServer && seenText && (
                  <p className="mt-1 text-xs text-slate-500">{seenText}</p>
                )}
              </div>
            </div>
          );
        })}

        {showNew && (
          <div className="sticky bottom-0 flex justify-center">
            <button
              type="button"
              onClick={scrollToBottom}
              className="rounded-full bg-cyan-400 px-3 py-1 text-xs font-semibold text-slate-950 shadow-lg"
            >
              New messages
            </button>
          </div>
        )}
      </div>

      {reconnecting && (
        <p role="status" className="text-xs text-amber-300">
          Reconnecting…
        </p>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          handleSend();
        }}
        className="space-y-1"
      >
        <label htmlFor="group-chat-input" className="sr-only">
          Message the group
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id="group-chat-input"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={MAX_BODY_LENGTH}
            rows={2}
            placeholder="Message your crew…"
            className="min-w-0 flex-1 resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
          />
          <button
            type="submit"
            disabled={sending || draft.trim().length === 0}
            className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Send
          </button>
        </div>
        {draft.length > 0 && (
          <p className="text-right text-xs text-slate-500">
            {draft.length}/{MAX_BODY_LENGTH}
          </p>
        )}
      </form>
    </section>
  );
}
