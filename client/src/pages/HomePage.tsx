import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getGroups, getPlaces, getPorts } from '../api/resources';
import type { GroupSummary, MyGroup, Place } from '../api/types';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { Skeleton } from '../components/Skeleton';
import { useAsyncData } from '../hooks/useAsyncData';
import { groupPlacesByCategory } from '../lib/places';
import { formatUnreadBadge } from '../lib/unread';
import { HomeMeetupsCard } from '../meetups/UpcomingMeetups';
import { useMyGroups } from '../mygroups/context';

function PlaceCard({ place }: { place: Place }) {
  return (
    <Link
      to={`/places/${place.id}`}
      className="block rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-cyan-400/40 hover:bg-slate-900"
    >
      <p className="font-medium text-slate-100">{place.name}</p>
      <p className="mt-1 text-xs text-slate-400">{place.distance_km.toFixed(1)} km away</p>
      {place.address && <p className="mt-2 truncate text-xs text-slate-500">{place.address}</p>}
    </Link>
  );
}

function GroupCard({ group }: { group: GroupSummary }) {
  return (
    <Link
      to={`/groups/${group.id}`}
      className="block rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-cyan-400/40 hover:bg-slate-900"
    >
      <p className="font-medium text-slate-100">{group.name}</p>
      <p className="mt-1 text-xs text-slate-400">
        {group.member_count} {group.member_count === 1 ? 'member' : 'members'}
      </p>
      {group.meetup_at && (
        <p className="mt-1 text-xs text-cyan-300">{new Date(group.meetup_at).toLocaleString()}</p>
      )}
    </Link>
  );
}

function activityTime(group: MyGroup): number {
  return group.lastMessage ? new Date(group.lastMessage.createdAt).getTime() : 0;
}

function RecentGroupRow({ group }: { group: MyGroup }) {
  const badge = formatUnreadBadge(group.unreadCount);

  return (
    <Link
      to={`/groups/${group.id}?tab=chat`}
      className="block rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-cyan-400/40 hover:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-100">{group.name}</p>
          <p className="mt-1 text-xs text-slate-400">{group.portName}</p>
        </div>
        {badge && (
          <span className="shrink-0 rounded-full bg-cyan-400 px-2 py-0.5 text-xs font-semibold text-slate-950">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-2 truncate text-xs text-slate-400">
        {group.lastMessage ? (
          <>
            <span>{group.lastMessage.senderName}: </span>
            {group.lastMessage.body}
          </>
        ) : (
          'No messages yet'
        )}
      </p>
    </Link>
  );
}

function MyGroupsSection() {
  const { groups } = useMyGroups();
  const recent = [...groups].sort((a, b) => activityTime(b) - activityTime(a)).slice(0, 3);

  return (
    <section className="space-y-3" aria-labelledby="recent-groups-heading">
      <div className="flex items-center justify-between gap-3">
        <h2 id="recent-groups-heading" className="text-lg font-semibold text-slate-100">
          My groups
        </h2>
        <Link
          to="/my-groups"
          className="text-sm font-medium text-cyan-300 hover:text-cyan-200"
        >
          See all
        </Link>
      </div>

      {recent.length === 0 ? (
        <p className="text-sm text-slate-400">You haven&apos;t joined any groups yet.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {recent.map((group) => (
            <RecentGroupRow key={group.id} group={group} />
          ))}
        </div>
      )}
    </section>
  );
}

function PlacesSection({ portId }: { portId: number }) {
  const places = useAsyncData(() => getPlaces(portId, 6), [portId]);

  return (
    <section className="space-y-4" aria-labelledby="nearby-places-heading">
      <h2 id="nearby-places-heading" className="text-lg font-semibold text-slate-100">
        Nearby places
      </h2>

      {places.status === 'loading' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-24" />
          ))}
        </div>
      )}

      {places.status === 'error' && <ErrorNotice message={places.message} />}

      {places.status === 'success' && places.data.length === 0 && (
        <p className="text-sm text-slate-400">No places found near this port yet.</p>
      )}

      {places.status === 'success' && places.data.length > 0 && (
        <div className="space-y-5">
          {groupPlacesByCategory(places.data).map((group) => (
            <div key={group.category}>
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-400">
                {group.label}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {group.places.map((place) => (
                  <PlaceCard key={place.id} place={place} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function GroupsSection({ portId }: { portId: number }) {
  const groups = useAsyncData(() => getGroups(portId), [portId]);
  const myGroups =
    groups.status === 'success' ? groups.data.filter((group) => group.is_member) : [];

  return (
    <section className="space-y-3" aria-labelledby="my-groups-heading">
      <h2 id="my-groups-heading" className="text-lg font-semibold text-slate-100">
        My groups at this port
      </h2>

      {groups.status === 'loading' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}

      {groups.status === 'error' && <ErrorNotice message={groups.message} />}

      {groups.status === 'success' && myGroups.length === 0 && (
        <p className="text-sm text-slate-400">
          You haven&apos;t joined any groups at this port yet.{' '}
          <Link to="/groups" className="font-medium text-cyan-300 hover:text-cyan-200">
            Browse groups
          </Link>
          .
        </p>
      )}

      {groups.status === 'success' && myGroups.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {myGroups.map((group) => (
            <GroupCard key={group.id} group={group} />
          ))}
        </div>
      )}
    </section>
  );
}

export function HomePage() {
  const { user, updateMe } = useAuth();
  const ports = useAsyncData(() => getPorts(), []);
  const [savingPort, setSavingPort] = useState(false);
  const [portError, setPortError] = useState<string | null>(null);

  const nextPortId = user?.nextPortId ?? null;
  const portList =
    ports.status === 'success' ? [...ports.data].sort((a, b) => a.name.localeCompare(b.name)) : [];
  const nextPort = nextPortId === null ? undefined : portList.find((port) => port.id === nextPortId);

  async function handlePortChange(value: string) {
    setPortError(null);
    const portId = Number(value);
    if (!Number.isInteger(portId) || portId <= 0) {
      return;
    }

    setSavingPort(true);
    try {
      await updateMe({ nextPortId: portId });
    } catch (err) {
      setPortError(err instanceof ApiError ? err.message : 'Could not update your next port.');
    } finally {
      setSavingPort(false);
    }
  }

  return (
    <div className="space-y-6">
      <HomeMeetupsCard />

      <section
        className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
        aria-labelledby="next-port-heading"
      >
        <h1 id="next-port-heading" className="text-lg font-semibold text-slate-100">
          Next port
        </h1>

        {ports.status === 'loading' && (
          <div className="mt-3 space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-10 w-full" />
          </div>
        )}

        {ports.status === 'error' && (
          <div className="mt-3">
            <ErrorNotice message={ports.message} />
          </div>
        )}

        {ports.status === 'success' && (
          <div className="mt-3 space-y-4">
            {nextPort ? (
              <div>
                <p className="text-2xl font-semibold text-slate-100">{nextPort.name}</p>
                <p className="text-sm text-slate-400">{nextPort.country}</p>
              </div>
            ) : (
              <p className="text-sm text-slate-400">
                No next port yet. Pick the port where you&apos;ll dock next to see nearby places and
                your groups.
              </p>
            )}

            <div className="space-y-1.5">
              <label htmlFor="next-port" className="block text-sm font-medium text-slate-200">
                Next port
              </label>
              <select
                id="next-port"
                value={nextPortId ?? ''}
                onChange={(event) => handlePortChange(event.target.value)}
                disabled={savingPort}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
              >
                <option value="">Select a port…</option>
                {portList.map((port) => (
                  <option key={port.id} value={port.id}>
                    {port.name}, {port.country}
                  </option>
                ))}
              </select>
              {savingPort && (
                <p role="status" className="text-xs text-slate-400">
                  Saving…
                </p>
              )}
              {portError && <ErrorNotice message={portError} />}
            </div>
          </div>
        )}
      </section>

      <MyGroupsSection />

      {nextPortId === null ? (
        <section className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-6 text-center">
          <p className="text-sm text-slate-400">
            Set your next port above to see the 6 nearest places and your groups at that port.
          </p>
        </section>
      ) : (
        <>
          <PlacesSection portId={nextPortId} />
          <GroupsSection portId={nextPortId} />
        </>
      )}
    </div>
  );
}
