import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { deleteGroup, getGroup, joinGroup, leaveGroup, updateGroup } from '../api/resources';
import type { GroupDetail, GroupMember, GroupSummary } from '../api/types';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { FormField } from '../components/FormField';
import { MeetupTimeInput } from '../components/MeetupTimeInput';
import { Skeleton } from '../components/Skeleton';
import { GroupChat } from '../groups/GroupChat';
import { useAsyncData } from '../hooks/useAsyncData';
import {
  dateTimeLocalToIso,
  formatLocalDateTime,
  toDateTimeLocalValue,
} from '../lib/datetime';
import { categoryLabel } from '../lib/places';

function GroupNotFound() {
  return (
    <section className="max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
      <h1 className="text-xl font-semibold text-slate-100">Group not found</h1>
      <p className="mt-2 text-sm text-slate-400">This group may have been deleted.</p>
      <Link
        to="/groups"
        className="mt-4 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200"
      >
        Back to groups
      </Link>
    </section>
  );
}

function EditGroupForm({
  group,
  onSaved,
  onCancel,
}: {
  group: GroupSummary;
  onSaved: (group: GroupSummary) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description ?? '');
  const [meetupLocal, setMeetupLocal] = useState(toDateTimeLocalValue(group.meetup_at));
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
      const updated = await updateGroup(group.id, {
        name: trimmedName,
        description: description.trim() || null,
        meetupAt: dateTimeLocalToIso(meetupLocal),
      });
      onSaved(updated);
    } catch (err) {
      const apiError = err instanceof ApiError ? err : null;
      const fields = apiError?.fields ?? {};
      setNameError(fields.name?.[0]);
      const otherField = Object.entries(fields).find(([key]) => key !== 'name');
      if (otherField) {
        setFormError(otherField[1]?.[0] ?? 'Please check the form.');
      } else if (!fields.name) {
        setFormError(apiError?.message ?? 'Could not save the group.');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="mt-4 space-y-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4"
      onSubmit={handleSubmit}
      noValidate
    >
      {formError && <ErrorNotice message={formError} />}

      <FormField
        id="edit-group-name"
        label="Name"
        value={name}
        onChange={setName}
        error={nameError}
      />

      <div className="space-y-1.5">
        <label htmlFor="edit-group-description" className="block text-sm font-medium text-slate-200">
          Description <span className="text-slate-500">(optional)</span>
        </label>
        <textarea
          id="edit-group-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={3}
          maxLength={1000}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
        />
      </div>

      <MeetupTimeInput idPrefix="edit-group-meetup" value={meetupLocal} onChange={setMeetupLocal} />

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save changes'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg border border-slate-700 px-4 py-2 font-medium text-slate-300 transition hover:border-slate-500 disabled:opacity-60"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function DeleteDialog({
  groupName,
  deleting,
  error,
  onCancel,
  onConfirm,
}: {
  groupName: string;
  deleting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-group-title"
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-5"
      >
        <h2 id="delete-group-title" className="text-lg font-semibold text-slate-100">
          Delete this group?
        </h2>
        <p className="mt-2 text-sm text-slate-400">
          {groupName} and its planned places will be permanently removed.
        </p>

        {error && (
          <div className="mt-3">
            <ErrorNotice message={error} />
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition hover:border-slate-500 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:opacity-60"
          >
            {deleting ? 'Deleting…' : 'Confirm delete'}
          </button>
        </div>
      </div>
    </div>
  );
}

function GroupDetailView({ detail }: { detail: GroupDetail }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [group, setGroup] = useState<GroupSummary>(detail.group);
  const [members, setMembers] = useState<GroupMember[]>(detail.members);
  const [membershipPending, setMembershipPending] = useState(false);
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isOwner = user?.id === group.owner_id;
  const activeTab =
    group.is_member && searchParams.get('tab') === 'chat' ? 'chat' : 'details';

  function selectTab(tab: 'details' | 'chat') {
    const next = new URLSearchParams(searchParams);
    if (tab === 'chat') {
      next.set('tab', 'chat');
    } else {
      next.delete('tab');
    }
    setSearchParams(next, { replace: true });
  }

  async function handleToggleMembership() {
    if (!user || membershipPending || isOwner) {
      return;
    }

    const previousGroup = group;
    const previousMembers = members;
    const nextMember = !group.is_member;
    const self: GroupMember = { id: user.id, name: user.name, vessel: user.vessel };

    setMembershipError(null);
    setMembershipPending(true);
    setStatus(null);
    setGroup({
      ...group,
      is_member: nextMember,
      member_count: Math.max(0, group.member_count + (nextMember ? 1 : -1)),
    });
    setMembers(
      nextMember
        ? [...members.filter((member) => member.id !== user.id), self]
        : members.filter((member) => member.id !== user.id),
    );

    try {
      if (nextMember) {
        await joinGroup(group.id);
      } else {
        await leaveGroup(group.id);
      }
    } catch (err) {
      setGroup(previousGroup);
      setMembers(previousMembers);
      setMembershipError(
        err instanceof ApiError ? err.message : 'Could not update your membership.',
      );
    } finally {
      setMembershipPending(false);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteGroup(group.id);
      navigate('/groups', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Could not delete the group.');
      setConfirmingDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <Link to="/groups" className="text-sm font-medium text-cyan-300 hover:text-cyan-200">
          Back to groups
        </Link>

        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-100">{group.name}</h1>
            <p className="mt-1 text-sm text-slate-400">
              {group.member_count} {group.member_count === 1 ? 'member' : 'members'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {isOwner ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStatus(null);
                    setEditing((current) => !current);
                    selectTab('details');
                  }}
                  className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500"
                >
                  {editing ? 'Close editor' : 'Edit group'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError(null);
                    setConfirmingDelete(true);
                  }}
                  className="rounded-lg border border-rose-500/50 px-3 py-2 text-sm font-medium text-rose-300 transition hover:bg-rose-500/10"
                >
                  Delete group
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleToggleMembership}
                disabled={membershipPending}
                aria-pressed={group.is_member}
                aria-busy={membershipPending}
                className={[
                  'rounded-lg px-4 py-2 text-sm font-semibold transition disabled:opacity-60',
                  group.is_member
                    ? 'border border-slate-700 text-slate-200 hover:border-rose-400/60 hover:text-rose-300'
                    : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300',
                ].join(' ')}
              >
                {group.is_member ? 'Leave group' : 'Join group'}
              </button>
            )}
          </div>
        </div>

        {group.description && <p className="mt-3 text-sm text-slate-300">{group.description}</p>}

        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Meetup</dt>
            <dd className="text-slate-100">
              {group.meetup_at ? (
                <>
                  <time dateTime={group.meetup_at}>{formatLocalDateTime(group.meetup_at)}</time>
                  <span className="ml-1 text-xs text-slate-500">(your local time)</span>
                </>
              ) : (
                'Not set'
              )}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Owner</dt>
            <dd className="text-slate-100">{isOwner ? 'You' : 'Another crew member'}</dd>
          </div>
        </dl>
      </div>

      {group.is_member && (
        <div
          role="tablist"
          aria-label="Group sections"
          className="flex gap-1 border-b border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'details'}
            onClick={() => selectTab('details')}
            className={[
              'rounded-t-lg px-4 py-2 text-sm font-medium transition',
              activeTab === 'details'
                ? 'border-b-2 border-cyan-400 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200',
            ].join(' ')}
          >
            Details
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => selectTab('chat')}
            className={[
              'rounded-t-lg px-4 py-2 text-sm font-medium transition',
              activeTab === 'chat'
                ? 'border-b-2 border-cyan-400 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200',
            ].join(' ')}
          >
            Chat
          </button>
        </div>
      )}

      {editing && isOwner && (
        <EditGroupForm
          group={group}
          onSaved={(updated) => {
            setGroup((current) => ({ ...current, ...updated }));
            setEditing(false);
            setStatus('Group updated.');
          }}
          onCancel={() => setEditing(false)}
        />
      )}

      {status && (
        <p
          role="status"
          className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300"
        >
          {status}
        </p>
      )}

      {membershipError && <ErrorNotice message={membershipError} />}

      {activeTab === 'details' ? (
        <>
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-lg font-semibold text-slate-100">Members</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {members.map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-3">
                  <Link
                    to={`/crew/${member.id}`}
                    className="font-medium text-cyan-300 hover:text-cyan-200"
                  >
                    {member.name}
                  </Link>
                  <span className="text-slate-500">{member.vessel ?? 'Vessel not set'}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="text-lg font-semibold text-slate-100">Planned places</h2>
            {detail.places.length === 0 ? (
              <p className="mt-2 text-sm text-slate-400">
                No places planned yet. Add some from the{' '}
                <Link to="/map" className="font-medium text-cyan-300 hover:text-cyan-200">
                  map
                </Link>
                .
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {detail.places.map((place) => (
                  <li key={place.id} className="flex items-center justify-between gap-3">
                    <Link
                      to={`/places/${place.id}`}
                      className="font-medium text-cyan-300 hover:text-cyan-200"
                    >
                      {place.name}
                    </Link>
                    <span className="text-slate-500">{categoryLabel(place.category)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <GroupChat groupId={group.id} />
      )}

      {confirmingDelete && (
        <DeleteDialog
          groupName={group.name}
          deleting={deleting}
          error={deleteError}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={handleDelete}
        />
      )}

      {deleteError && !confirmingDelete && <ErrorNotice message={deleteError} />}
    </div>
  );
}

export function GroupDetailPage() {
  const { id } = useParams<{ id: string }>();
  const groupId = Number(id);
  const validId = Number.isInteger(groupId) && groupId > 0;

  const detail = useAsyncData(
    () => (validId ? getGroup(groupId) : Promise.reject(new ApiError('Group not found', 404))),
    [groupId, validId],
  );

  if (!validId) {
    return <GroupNotFound />;
  }

  if (detail.status === 'loading') {
    return (
      <div className="max-w-3xl space-y-3">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (detail.status === 'error') {
    if (detail.code === 404) {
      return <GroupNotFound />;
    }
    return <ErrorNotice message={detail.message} />;
  }

  return <GroupDetailView key={detail.data.group.id} detail={detail.data} />;
}
