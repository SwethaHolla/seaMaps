import { useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/context';
import { ErrorNotice } from '../components/ErrorNotice';
import { FormField } from '../components/FormField';

export function ProfilePage() {
  const { user, updateMe } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [vessel, setVessel] = useState(user?.vessel ?? '');
  const [vesselMmsi, setVesselMmsi] = useState(user?.vesselMmsi ?? '');
  const [nameError, setNameError] = useState<string | undefined>();
  const [vesselMmsiError, setVesselMmsiError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!user) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    setFormError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Name is required');
      return;
    }
    setNameError(undefined);

    const trimmedMmsi = vesselMmsi.trim();
    if (trimmedMmsi && !/^[0-9]{9}$/.test(trimmedMmsi)) {
      setVesselMmsiError('MMSI must be 9 digits');
      return;
    }
    setVesselMmsiError(undefined);

    setSaving(true);
    try {
      await updateMe({
        name: trimmedName,
        vessel: vessel.trim() || null,
        vesselMmsi: trimmedMmsi || null,
      });
      setSaved(true);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <h1 className="text-2xl font-semibold text-slate-100">Profile</h1>
        <p className="mt-1 text-sm text-slate-400">Update how your crew sees you.</p>

        <div className="mt-5">
          <p className="text-sm font-medium text-slate-200">Email</p>
          <p className="mt-1 text-slate-100">{user.email}</p>
          <p className="text-xs text-slate-500">Only you can see your email.</p>
        </div>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
          {formError && <ErrorNotice message={formError} />}
          {saved && (
            <p
              role="status"
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300"
            >
              Profile updated.
            </p>
          )}

          <FormField
            id="name"
            label="Name"
            value={name}
            onChange={setName}
            error={nameError}
            autoComplete="name"
          />
          <FormField
            id="vessel"
            label="Vessel"
            value={vessel}
            onChange={setVessel}
            optional
            autoComplete="organization"
          />
          <FormField
            id="vesselMmsi"
            label="MMSI"
            value={vesselMmsi}
            onChange={setVesselMmsi}
            error={vesselMmsiError}
            optional
            hint={
              <p className="text-xs text-slate-500">
                The 9-digit MMSI lets SeaMaps follow your ship's AIS destination.
              </p>
            }
          />

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </section>
    </div>
  );
}
