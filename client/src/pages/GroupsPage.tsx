import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import { createGroup, getGroups, joinGroup, leaveGroup } from '../api/resources';
import type { GroupSummary } from '../api/types';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { FormField } from '../components/FormField';
import { Skeleton } from '../components/Skeleton';
import { useAsyncData } from '../hooks/useAsyncData';
import { dateTimeLocalToIso, formatLocalDateTime } from '../lib/datetime';

function NoPort() {
  return (
    <section className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-6 text-center">
      <h1 className="text-lg font-semibold text-slate-100">Groups</h1>
      <p className="mt-2 text-sm text-slate-400">
        Set your next port to see groups and plan shore leave with your crew.
      </p>
      <Link
        to="/"
        className="mt-4 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200"
      >
        Choose your next port
      </Link>
    </section>
  );
}

function GroupCard({
  group,
  isOwner,
  pending,
  onToggle,
}: {
  group: GroupSummary;
  isOwner: boolean;
  pending: boolean;
  onToggle: (group: GroupSummary) => void;
}) {
  return (
    <article className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to={`/groups/${group.id}`}
            className="font-medium text-slate-100 transition hover:text-cyan-300"
          >
            {group.name}
          </Link>
          {group.description && <p className="mt-1 text-sm text-slate-400">{group.description}</p>}
          <p className="mt-2 text-xs text-slate-500">
            {group.member_count} {group.member_count === 1 ? 'member' : 'members'}
          </p>
          {group.meetup_at && (
            <p className="mt-1 text-xs text-cyan-300">
              Meetup: {formatLocalDateTime(group.meetup_at)}
            </p>
          )}
        </div>

        {isOwner ? (
          <span className="shrink-0 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-400">
            Your group
          </span>
        ) : (
          <button
            type="button"
            onClick={() => onToggle(group)}
            disabled={pending}
            aria-pressed={group.is_member}
            aria-busy={pending}
            className={[
              'shrink-0 rounded-lg px-3 py-2 text-sm font-semibold transition disabled:opacity-60',
              group.is_member
                ? 'border border-slate-700 text-slate-300 hover:border-rose-400/60 hover:text-rose-300'
                : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300',
            ].join(' ')}
          >
            {group.is_member ? 'Joined' : 'Join'}
          </button>
        )}
      </div>
    </article>
  );
}

function CreateGroupForm({
  portId,
  onCreated,
}: {
  portId: number;
  onCreated: (group: GroupSummary) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [meetupLocal, setMeetupLocal] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Name is required');
      return;
    }
    setNameError(undefined);

    setSaving(true);
    try {
      const group = await createGroup({
        portId,
        name: trimmedName,
        description: description.trim() || null,
        meetupAt: dateTimeLocalToIso(meetupLocal),
      });
      onCreated(group);
      setName('');
      setDescription('');
      setMeetupLocal('');
    } catch (err) {
      const apiError = err instanceof ApiError ? err : null;
      const fields = apiError?.fields ?? {};
      setNameError(fields.name?.[0]);
      const otherField = Object.entries(fields).find(([key]) => key !== 'name');
      if (otherField) {
        setFormError(otherField[1]?.[0] ?? 'Please check the form.');
      } else if (!fields.name) {
        setFormError(apiError?.message ?? 'Could not create the group.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="create-group-heading"
      className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
    >
      <h2 id="create-group-heading" className="text-lg font-semibold text-slate-100">
        Create group
      </h2>

      <form className="mt-4 space-y-4" onSubmit={handleSubmit} noValidate>
        {formError && <ErrorNotice message={formError} />}

        <FormField
          id="group-name"
          label="Name"
          value={name}
          onChange={setName}
          error={nameError}
        />

        <div className="space-y-1.5">
          <label htmlFor="group-description" className="block text-sm font-medium text-slate-200">
            Description <span className="text-slate-500">(optional)</span>
          </label>
          <textarea
            id="group-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            maxLength={1000}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="group-meetup" className="block text-sm font-medium text-slate-200">
            Meetup time <span className="text-slate-500">(optional, your local time)</span>
          </label>
          <input
            id="group-meetup"
            type="datetime-local"
            value={meetupLocal}
            onChange={(event) => setMeetupLocal(event.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30 sm:max-w-xs"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? 'Creating…' : 'Create group'}
        </button>
      </form>
    </section>
  );
}

function GroupsBoard({ portId }: { portId: number }) {
  const { user } = useAuth();
  const loaded = useAsyncData(() => getGroups(portId), [portId]);
  const [createdGroups, setCreatedGroups] = useState<GroupSummary[]>([]);
  const [overrides, setOverrides] = useState<
    Record<number, { is_member: boolean; member_count: number }>
  >({});
  const [pending, setPending] = useState<Record<number, boolean>>({});
  const [membershipError, setMembershipError] = useState<string | null>(null);

  const baseGroups = loaded.status === 'success' ? loaded.data : [];
  const groups = [...createdGroups, ...baseGroups].map((group) => {
    const override = overrides[group.id];
    return override ? { ...group, ...override } : group;
  });

  function handleCreated(group: GroupSummary) {
    setCreatedGroups((current) => [group, ...current]);
  }

  async function handleToggle(group: GroupSummary) {
    if (group.owner_id === user?.id || pending[group.id]) {
      return;
    }

    const previous = { is_member: group.is_member, member_count: group.member_count };
    const nextMember = !group.is_member;

    setMembershipError(null);
    setPending((current) => ({ ...current, [group.id]: true }));
    setOverrides((current) => ({
      ...current,
      [group.id]: {
        is_member: nextMember,
        member_count: Math.max(0, group.member_count + (nextMember ? 1 : -1)),
      },
    }));

    try {
      if (nextMember) {
        await joinGroup(group.id);
      } else {
        await leaveGroup(group.id);
      }
    } catch (err) {
      setOverrides((current) => ({ ...current, [group.id]: previous }));
      setMembershipError(
        err instanceof ApiError ? err.message : 'Could not update your membership.',
      );
    } finally {
      setPending((current) => {
        const next = { ...current };
        delete next[group.id];
        return next;
      });
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-slate-100">Groups</h1>
        <p className="mt-1 text-sm text-slate-400">Plan shore leave with your crew.</p>
      </header>

      <CreateGroupForm portId={portId} onCreated={handleCreated} />

      <section className="space-y-3" aria-labelledby="groups-list-heading">
        <h2 id="groups-list-heading" className="text-lg font-semibold text-slate-100">
          Groups at this port
        </h2>

        {loaded.status === 'loading' && (
          <div className="space-y-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
        )}

        {loaded.status === 'error' && <ErrorNotice message={loaded.message} />}

        {membershipError && <ErrorNotice message={membershipError} />}

        {loaded.status === 'success' && groups.length === 0 && (
          <p className="text-sm text-slate-400">
            No groups at this port yet. Create the first one above.
          </p>
        )}

        {loaded.status === 'success' && groups.length > 0 && (
          <div className="space-y-3">
            {groups.map((group) => (
              <GroupCard
                key={group.id}
                group={group}
                isOwner={group.owner_id === user?.id}
                pending={pending[group.id] ?? false}
                onToggle={handleToggle}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function GroupsPage() {
  const { user } = useAuth();
  const portId = user?.nextPortId ?? null;

  if (portId === null) {
    return <NoPort />;
  }

  return <GroupsBoard key={portId} portId={portId} />;
}
