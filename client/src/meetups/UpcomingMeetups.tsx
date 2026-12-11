import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { MyGroup } from '../api/types';
import { useMyGroups } from '../mygroups/context';
import { formatCountdown, formatMeetupTime, getMeetupEntries } from './time';
import type { MeetupEntry } from './time';

const TICK_INTERVAL_MS = 30_000;

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  return now;
}

function MeetupItem({ entry, now }: { entry: MeetupEntry; now: number }) {
  const { group } = entry;

  return (
    <li>
      <Link
        to={`/groups/${group.id}`}
        className="block rounded-lg border border-slate-800 bg-slate-950/40 p-3 transition hover:border-cyan-400/40 hover:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 truncate text-sm font-medium text-slate-100">{group.name}</p>
          <span
            className={
              entry.happening
                ? 'shrink-0 text-xs font-semibold text-emerald-300'
                : 'shrink-0 text-xs font-medium text-cyan-300'
            }
          >
            {formatCountdown(entry.start, now)}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-400">{group.portName}</p>
        {group.meetupAt && (
          <p className="mt-1 text-xs text-slate-500">
            {formatMeetupTime(group.meetupAt, group.portName, group.portTimezone)}
          </p>
        )}
      </Link>
    </li>
  );
}

export function UpcomingMeetupsList({ groups }: { groups: MyGroup[] }) {
  const now = useNow();
  const entries = getMeetupEntries(groups, now);

  if (entries.length === 0) {
    return (
      <p className="text-sm text-slate-400">
        No upcoming meetups —{' '}
        <Link to="/groups" className="font-medium text-cyan-300 hover:text-cyan-200">
          join a group
        </Link>
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {entries.map((entry) => (
        <MeetupItem key={entry.group.id} entry={entry} now={now} />
      ))}
    </ul>
  );
}

export function UpcomingMeetups() {
  const { groups } = useMyGroups();

  return (
    <aside className="hidden sm:block" aria-labelledby="upcoming-meetups-heading">
      <div className="sticky top-20 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <h2 id="upcoming-meetups-heading" className="text-sm font-semibold text-slate-200">
          Upcoming meetups
        </h2>
        <div className="mt-3">
          <UpcomingMeetupsList groups={groups} />
        </div>
      </div>
    </aside>
  );
}

export function HomeMeetupsCard() {
  const { groups } = useMyGroups();

  return (
    <details className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:hidden">
      <summary className="cursor-pointer list-none">
        <h2 id="upcoming-meetups-home-heading" className="inline text-lg font-semibold text-slate-100">
          Upcoming meetups
        </h2>
      </summary>
      <div className="mt-3">
        <UpcomingMeetupsList groups={groups} />
      </div>
    </details>
  );
}
