import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { addPlaceToGroup, getGroups, getPlace, getPorts } from '../api/resources';
import type { PlaceBase } from '../api/types';
import { useChat } from '../chat/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { Skeleton } from '../components/Skeleton';
import { StaticPlaceMap } from '../components/StaticPlaceMap';
import { useAsyncData } from '../hooks/useAsyncData';
import { haversineKm } from '../lib/geo';
import { categoryLabel } from '../lib/places';

function PlaceNotFound() {
  return (
    <section className="max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
      <h1 className="text-xl font-semibold text-slate-100">Place not found</h1>
      <p className="mt-2 text-sm text-slate-400">This place may have been removed.</p>
      <Link
        to="/map"
        className="mt-4 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200"
      >
        Back to the map
      </Link>
    </section>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-100">{value}</dd>
    </div>
  );
}

function AddToGroup({ portId, placeId }: { portId: number; placeId: number }) {
  const groups = useAsyncData(() => getGroups(portId), [portId]);
  const myGroups = groups.status === 'success' ? groups.data.filter((group) => group.is_member) : [];

  const [selected, setSelected] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);

    const groupId = Number(selected);
    if (!Number.isInteger(groupId) || groupId <= 0) {
      setError('Choose a group first.');
      return;
    }

    setSaving(true);
    try {
      await addPlaceToGroup(groupId, placeId);
      setMessage('Added to the group.');
      setSelected('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add this place to the group.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="add-to-group-heading"
      className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
    >
      <h2 id="add-to-group-heading" className="text-lg font-semibold text-slate-100">
        Add to a group
      </h2>

      {groups.status === 'loading' && <Skeleton className="mt-3 h-10 w-full" />}

      {groups.status === 'error' && (
        <div className="mt-3">
          <ErrorNotice message={groups.message} />
        </div>
      )}

      {groups.status === 'success' && myGroups.length === 0 && (
        <p className="mt-2 text-sm text-slate-400">
          You need to join or create a group at this port first.{' '}
          <Link to="/groups" className="font-medium text-cyan-300 hover:text-cyan-200">
            Go to groups
          </Link>
          .
        </p>
      )}

      {groups.status === 'success' && myGroups.length > 0 && (
        <form onSubmit={handleAdd} className="mt-3 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="group-select" className="sr-only">
            Add to group
          </label>
          <select
            id="group-select"
            value={selected}
            onChange={(event) => setSelected(event.target.value)}
            disabled={saving}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30 sm:max-w-xs"
          >
            <option value="">Choose a group…</option>
            {myGroups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={saving || selected === ''}
            className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60"
          >
            {saving ? 'Adding…' : 'Add to group'}
          </button>
        </form>
      )}

      {message && (
        <p role="status" className="mt-3 text-sm text-emerald-300">
          {message}
        </p>
      )}

      {error && (
        <div className="mt-3">
          <ErrorNotice message={error} />
        </div>
      )}
    </section>
  );
}

function AskAssistant({ placeId }: { placeId: number }) {
  const { openChat } = useChat();

  return (
    <section
      aria-labelledby="ask-assistant-heading"
      className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
    >
      <h2 id="ask-assistant-heading" className="text-lg font-semibold text-slate-100">
        Ask SeaMaps
      </h2>
      <p className="mt-2 text-sm text-slate-400">
        Get a quick take on this place before you head ashore.
      </p>
      <button
        type="button"
        onClick={() => openChat(placeId)}
        className="mt-3 rounded-lg border border-cyan-400/60 px-4 py-2 text-sm font-semibold text-cyan-300 transition hover:bg-cyan-400/10"
      >
        Ask SeaMaps about this
      </button>
    </section>
  );
}

export function PlaceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const placeId = Number(id);
  const validId = Number.isInteger(placeId) && placeId > 0;

  const place = useAsyncData(
    () => (validId ? getPlace(placeId) : Promise.reject(new ApiError('Place not found', 404))),
    [placeId, validId],
  );
  const ports = useAsyncData(() => getPorts(), []);

  if (!validId) {
    return <PlaceNotFound />;
  }

  if (place.status === 'loading') {
    return (
      <div className="max-w-3xl space-y-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-56 w-full rounded-2xl" />
        <Skeleton className="h-28 w-full rounded-2xl" />
      </div>
    );
  }

  if (place.status === 'error') {
    if (place.code === 404) {
      return <PlaceNotFound />;
    }
    return <ErrorNotice message={place.message} />;
  }

  const placeData: PlaceBase = place.data;
  const port =
    ports.status === 'success'
      ? ports.data.find((item) => item.id === placeData.port_id)
      : undefined;
  const distanceKm = port ? haversineKm(placeData, port) : null;

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <Link to="/map" className="text-sm font-medium text-cyan-300 hover:text-cyan-200">
          Back to map
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-100">{placeData.name}</h1>
        <p className="mt-1 text-sm text-slate-400">{categoryLabel(placeData.category)}</p>
      </div>

      <StaticPlaceMap place={placeData} />

      <dl className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-5 text-sm sm:grid-cols-3">
        <DetailRow label="Address" value={placeData.address ?? 'Address not listed'} />
        <DetailRow
          label="Opening hours"
          value={placeData.opening_hours ?? 'Opening hours not listed'}
        />
        <div>
          <dt className="text-slate-500">Distance from port</dt>
          <dd className="text-slate-100">
            {distanceKm !== null
              ? `${distanceKm.toFixed(1)} km`
              : ports.status === 'loading'
                ? 'Calculating…'
                : 'Unavailable'}
          </dd>
        </div>
      </dl>

      {ports.status === 'error' && (
        <ErrorNotice message={`Could not load the distance: ${ports.message}`} />
      )}

      <AddToGroup portId={placeData.port_id} placeId={placeData.id} />

      <AskAssistant placeId={placeData.id} />
    </div>
  );
}
