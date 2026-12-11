import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { MeetupTimeInput } from './MeetupTimeInput';

function Harness({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);

  return (
    <div>
      <MeetupTimeInput idPrefix="meetup" value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </div>
  );
}

afterEach(() => {
  cleanup();
});

describe('MeetupTimeInput', () => {
  it('enables the time dropdown after a date is picked and combines the value', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const time = screen.getByLabelText('Time');
    expect(time).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-06-01' } });
    expect(time).toBeEnabled();

    await user.selectOptions(time, '18:00');
    expect(screen.getByTestId('value')).toHaveTextContent('2026-06-01T18:00');
  });

  it('keeps a non-hourly existing time selectable', () => {
    render(<Harness initial="2026-06-01T09:15" />);

    expect(screen.getByLabelText('Time')).toHaveValue('09:15');
    expect(screen.getByRole('option', { name: '09:15' })).toBeInTheDocument();
  });
});
