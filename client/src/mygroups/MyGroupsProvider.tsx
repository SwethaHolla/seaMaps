import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getMyGroups } from '../api/resources';
import type { MyGroup } from '../api/types';
import { useAuth } from '../auth/context';
import type { MeetupReminder } from '../meetups/reminders';
import { useMeetupReminders } from '../meetups/useMeetupReminders';
import { MyGroupsContext } from './context';
import { buildGroupNotifications } from './notifications';
import type { GroupNotification, GroupToast, MyGroupsContextValue } from './types';

const POLL_INTERVAL_MS = 20_000;
const MAX_TOASTS = 3;

function parseActiveChatGroup(pathname: string, search: string): number | null {
  const match = pathname.match(/^\/groups\/(\d+)\/?$/);
  if (!match) {
    return null;
  }
  if (new URLSearchParams(search).get('tab') !== 'chat') {
    return null;
  }
  const id = Number(match[1]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function MyGroupsProvider({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [toasts, setToasts] = useState<GroupToast[]>([]);

  const previousRef = useRef<MyGroup[] | null>(null);
  const inFlightRef = useRef(false);
  const toastIdRef = useRef(0);

  const activeGroupId = parseActiveChatGroup(location.pathname, location.search);
  const contextRef = useRef({ userName: user?.name ?? '', activeGroupId });
  contextRef.current = { userName: user?.name ?? '', activeGroupId };

  const pushToasts = useCallback((notifications: GroupNotification[]) => {
    if (notifications.length === 0) {
      return;
    }
    setToasts((current) => {
      const additions = notifications.map((notification) => ({
        ...notification,
        id: (toastIdRef.current += 1),
      }));
      return [...current, ...additions].slice(-MAX_TOASTS);
    });
  }, []);

  const fetchGroups = useCallback(async () => {
    if (inFlightRef.current || !user) {
      return;
    }
    const { userName, activeGroupId: activeId } = contextRef.current;

    inFlightRef.current = true;
    try {
      const next = await getMyGroups();
      const notifications = buildGroupNotifications(previousRef.current, next, {
        currentUserName: userName,
        activeGroupId: activeId,
      });
      previousRef.current = next;
      setGroups(next);
      setLoaded(true);
      pushToasts(notifications);
    } catch {
      // Keep the last known groups when a poll fails; the next tick retries.
    } finally {
      inFlightRef.current = false;
    }
  }, [user, pushToasts]);

  const handleMeetupReminder = useCallback(
    (reminder: MeetupReminder) => {
      pushToasts([{ groupId: reminder.groupId, message: reminder.message }]);
    },
    [pushToasts],
  );

  useMeetupReminders(groups, handleMeetupReminder);

  useEffect(() => {
    if (status !== 'authenticated' || !user) {
      previousRef.current = null;
      setGroups([]);
      setLoaded(false);
      setToasts([]);
      return;
    }

    void fetchGroups();

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchGroups();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchGroups();
      }
    };
    const handleFocus = () => {
      void fetchGroups();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    };
  }, [status, user, fetchGroups]);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const openToast = useCallback(
    (toast: GroupToast) => {
      dismissToast(toast.id);
      navigate(`/groups/${toast.groupId}?tab=chat`);
    },
    [dismissToast, navigate],
  );

  const totalUnread = groups.reduce((sum, group) => sum + group.unreadCount, 0);

  const value = useMemo<MyGroupsContextValue>(
    () => ({ groups, totalUnread, loaded, refresh: () => void fetchGroups() }),
    [groups, totalUnread, loaded, fetchGroups],
  );

  return (
    <MyGroupsContext.Provider value={value}>
      {children}

      {toasts.length > 0 && (
        <div
          className="fixed inset-x-3 bottom-20 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-80"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="flex items-stretch gap-2 rounded-xl border border-slate-700 bg-slate-900 p-2 shadow-xl"
            >
              <button
                type="button"
                onClick={() => openToast(toast)}
                className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left text-sm text-slate-100 transition hover:bg-slate-800"
              >
                {toast.message}
              </button>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-lg px-2 text-slate-500 transition hover:text-slate-200"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </MyGroupsContext.Provider>
  );
}
