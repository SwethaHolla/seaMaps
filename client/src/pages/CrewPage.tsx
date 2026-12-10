import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getCrew } from '../api/resources';
import { ErrorNotice } from '../components/ErrorNotice';
import { Skeleton } from '../components/Skeleton';
import { useAsyncData } from '../hooks/useAsyncData';

const FORBIDDEN_MESSAGE =
  'You can only view crew profiles for shipmates who share a group with you.';

function CrewNotFound() {
  return (
    <section className="max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
      <h1 className="text-xl font-semibold text-slate-100">Crew member not found</h1>
      <p className="mt-2 text-sm text-slate-400">This profile may have been removed.</p>
      <Link to="/groups" className="mt-4 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200">
        Back to your groups
      </Link>
    </section>
  );
}

export function CrewPage() {
  const { id } = useParams<{ id: string }>();
  const crewId = Number(id);
  const validId = Number.isInteger(crewId) && crewId > 0;

  const crew = useAsyncData(
    () =>
      validId ? getCrew(crewId) : Promise.reject(new ApiError('Crew member not found', 404)),
    [crewId, validId],
  );

  if (!validId) {
    return <CrewNotFound />;
  }

  if (crew.status === 'loading') {
    return (
      <div className="max-w-xl space-y-3">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (crew.status === 'error') {
    if (crew.code === 403) {
      return (
        <section className="max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
          <h1 className="text-xl font-semibold text-slate-100">Private profile</h1>
          <p className="mt-2 text-sm text-slate-400">{FORBIDDEN_MESSAGE}</p>
          <Link
            to="/groups"
            className="mt-4 inline-block text-sm font-medium text-cyan-300 hover:text-cyan-200"
          >
            Go to your groups
          </Link>
        </section>
      );
    }

    if (crew.code === 404) {
      return <CrewNotFound />;
    }

    return <ErrorNotice message={crew.message} />;
  }

  const profile = crew.data;

  return (
    <section className="max-w-xl rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
      <h1 className="text-2xl font-semibold text-slate-100">{profile.name}</h1>
      <p className="mt-1 text-sm text-slate-400">
        {profile.role === 'admin' ? 'Administrator' : 'Crew member'}
      </p>

      <dl className="mt-5 space-y-3 text-sm">
        <div>
          <dt className="text-slate-500">Vessel</dt>
          <dd className="text-slate-100">{profile.vessel ?? 'Not set'}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Next port</dt>
          <dd className="text-slate-100">{profile.next_port_name ?? 'Not set'}</dd>
        </div>
      </dl>

      <p className="mt-5 text-xs text-slate-500">Email addresses stay private.</p>
    </section>
  );
}
