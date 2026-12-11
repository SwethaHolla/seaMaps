const HOUR_OPTIONS = Array.from(
  { length: 24 },
  (_, hour) => `${String(hour).padStart(2, '0')}:00`,
);

const controlClass =
  'rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30 disabled:cursor-not-allowed disabled:opacity-60';

interface MeetupTimeInputProps {
  idPrefix: string;
  value: string;
  onChange: (value: string) => void;
}

export function MeetupTimeInput({ idPrefix, value, onChange }: MeetupTimeInputProps) {
  const datePart = value.length >= 10 ? value.slice(0, 10) : '';
  const timePart = value.length >= 16 ? value.slice(11, 16) : '';
  const dateId = `${idPrefix}-date`;
  const timeId = `${idPrefix}-time`;

  const timeOptions =
    timePart && !HOUR_OPTIONS.includes(timePart)
      ? [...HOUR_OPTIONS, timePart].sort()
      : HOUR_OPTIONS;

  return (
    <fieldset className="space-y-1.5">
      <legend className="block text-sm font-medium text-slate-200">
        Meetup time <span className="text-slate-500">(optional, your local time)</span>
      </legend>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <label htmlFor={dateId} className="block text-xs text-slate-400">
            Date
          </label>
          <input
            id={dateId}
            type="date"
            value={datePart}
            onChange={(event) => onChange(event.target.value ? `${event.target.value}T${timePart}` : '')}
            className={controlClass}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={timeId} className="block text-xs text-slate-400">
            Time
          </label>
          <select
            id={timeId}
            value={timePart}
            disabled={!datePart}
            onChange={(event) =>
              onChange(event.target.value ? `${datePart}T${event.target.value}` : `${datePart}T`)
            }
            className={controlClass}
          >
            <option value="">{datePart ? 'Select time…' : 'Pick a date first'}</option>
            {timeOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>
    </fieldset>
  );
}
