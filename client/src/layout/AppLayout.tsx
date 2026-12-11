import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/context';
import { ChatPanel } from '../chat/ChatPanel';
import { formatUnreadBadge } from '../lib/unread';
import { UpcomingMeetups } from '../meetups/UpcomingMeetups';
import { useMyGroups } from '../mygroups/context';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  unread?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', end: true },
  { to: '/map', label: 'Map' },
  { to: '/groups', label: 'Groups' },
  { to: '/my-groups', label: 'My Groups', unread: true },
  { to: '/profile', label: 'Profile' },
];

const desktopLinkClass = ({ isActive }: { isActive: boolean }) =>
  [
    'rounded-lg px-3 py-2 text-sm font-medium transition',
    isActive ? 'bg-slate-800 text-cyan-300' : 'text-slate-300 hover:bg-slate-800/60 hover:text-slate-100',
  ].join(' ');

const mobileLinkClass = ({ isActive }: { isActive: boolean }) =>
  ['flex flex-col items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition', isActive ? 'text-cyan-300' : 'text-slate-400'].join(
    ' ',
  );

export function AppLayout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { totalUnread } = useMyGroups();
  const unreadBadge = formatUnreadBadge(totalUnread);

  async function handleLogout() {
    await logout().catch(() => undefined);
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link to="/" className="text-lg font-bold tracking-tight text-cyan-300">
            SeaMaps
          </Link>

          <nav className="hidden items-center gap-1 sm:flex" aria-label="Main">
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={desktopLinkClass}>
                {item.label}
                {item.unread && unreadBadge && (
                  <span
                    aria-hidden="true"
                    className="ml-1 rounded-full bg-cyan-400 px-1.5 py-0.5 text-xs font-semibold text-slate-950"
                  >
                    {unreadBadge}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          <button
            type="button"
            onClick={handleLogout}
            className="hidden rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-300 transition hover:border-slate-600 hover:text-slate-100 sm:inline-flex"
          >
            Log out
          </button>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-6 px-4 pb-24 pt-4 sm:px-6 sm:pb-6">
        <main className="min-w-0 flex-1">
          <Outlet />
        </main>

        <div className="contents sm:flex sm:w-80 sm:shrink-0 sm:flex-col sm:gap-4">
          <UpcomingMeetups />
          <ChatPanel />
        </div>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/95 sm:hidden"
        aria-label="Main mobile"
      >
        <div className="flex items-center justify-around px-2 py-2">
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={mobileLinkClass}>
              <span>{item.label}</span>
              {item.unread && unreadBadge && (
                <span
                  aria-hidden="true"
                  className="rounded-full bg-cyan-400 px-1.5 text-[10px] font-semibold text-slate-950"
                >
                  {unreadBadge}
                </span>
              )}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={handleLogout}
            className="flex flex-col items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-400"
          >
            Log out
          </button>
        </div>
      </nav>
    </div>
  );
}
