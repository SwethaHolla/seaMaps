import { Link } from 'react-router-dom';
import type { MyGroup } from '../api/types';
import { Skeleton } from '../components/Skeleton';
import { formatDateTimeInZone, formatLocalTime } from '../lib/datetime';
import { formatUnreadBadge } from '../lib/unread';
import { useMyGroups } from '../mygroups/context';

function activityTime(group: MyGroup): number {
  return group.lastMessage ? new Date(group.lastMessage.createdAt).getTime() : 0;
}

function MyGroupRow({ group }: { group: MyGroup }) {
  const badge = formatUnreadBadge(group.unreadCount);

  return (
    <Link
      to={`/groups/${group.id}?tab=chat`}
      className="block rounded-2xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-cyan-400/40 hover:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-100">{group.name}</p>
          <p className="mt-0.5 text-xs text-slate-400">{group.portName}</p>
        </div>
        {badge && (
          <span className="shrink-0 rounded-full bg-cyan-400 px-2 py-0.5 text-xs font-semibold text-slate-950">
            {badge}
          </span>
        )}
      </div>

      <p className="mt-2 truncate text-sm text-slate-300">
        {group.lastMessage ? (
          <>
            <span className="text-slate-400">{group.lastMessage.senderName}: </span>
            {group.lastMessage.body}
          </>
        ) : (
          <span className="text-slate-500">No messages yet</span>
        )}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        {group.lastMessage && (
          <time dateTime={group.lastMessage.createdAt}>
            {formatLocalTime(group.lastMessage.createdAt)}
          </time>
        )}
        {group.meetupAt && (
          <span>
            Meetup: {formatDateTimeInZone(group.meetupAt, group.portTimezone)} (
            {group.portTimezone})
          </span>
        )}
      </div>
    </Link>
  );
}

export function MyGroupsPage() {
  const { groups, loaded } = useMyGroups();
  const sorted = [...groups].sort((a, b) => activityTime(b) - activityTime(a));

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-slate-100">My groups</h1>
        <p className="mt-1 text-sm text-slate-400">Every group you&apos;ve joined, across ports.</p>
      </header>

      {!loaded && (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      )}

      {loaded && sorted.length === 0 && (
        <section className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-6 text-center">
          <p className="text-sm text-slate-400">You haven&apos;t joined any groups yet.</p>
          <Link
            to="/groups"
            className="mt-3 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200"
          >
            Browse groups
          </Link>
        </section>
      )}

      {loaded && sorted.length > 0 && (
        <div className="space-y-3">
          {sorted.map((group) => (
            <MyGroupRow key={group.id} group={group} />
          ))}
        </div>
      )}
    </div>
  );
}
