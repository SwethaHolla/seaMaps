import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../api/client';
import type { Port } from '../api/types';
import { findPort, portLabel } from '../lib/ports';
import { ErrorNotice } from './ErrorNotice';

interface PortPickerProps {
  ports: Port[];
  currentPortId: number | null;
  onSelect: (port: Port) => Promise<void>;
  label?: string;
  submitLabel?: string;
}

export function PortPicker({
  ports,
  currentPortId,
  onSelect,
  label = 'Next port',
  submitLabel = 'Set port',
}: PortPickerProps) {
  const listId = useId();
  const currentPort = ports.find((port) => port.id === currentPortId);
  const currentLabel = currentPort ? portLabel(currentPort) : '';
  const [query, setQuery] = useState(currentLabel);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setQuery(currentLabel);
  }, [currentLabel]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const match = findPort(query, ports);
    if (!match) {
      setError('Type a port from the list, for example Rotterdam or Singapore.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSelect(match);
      setQuery(portLabel(match));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update your next port.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="space-y-2" onSubmit={handleSubmit} noValidate>
      <label htmlFor={listId} className="block text-sm font-medium text-slate-200">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={listId}
          list={`${listId}-options`}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setError(null);
          }}
          placeholder="Type a port name"
          autoComplete="off"
          disabled={saving || ports.length === 0}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${listId}-error` : undefined}
          className="min-w-52 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30 disabled:opacity-60"
        />
        <datalist id={`${listId}-options`}>
          {ports.map((port) => (
            <option key={port.id} value={portLabel(port)} />
          ))}
        </datalist>
        <button
          type="submit"
          disabled={saving || ports.length === 0}
          className="rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? 'Saving.' : submitLabel}
        </button>
      </div>
      {saving && (
        <p role="status" className="text-xs text-slate-400">
          Saving your next port.
        </p>
      )}
      {error && (
        <div id={`${listId}-error`}>
          <ErrorNotice message={error} />
        </div>
      )}
    </form>
  );
}
