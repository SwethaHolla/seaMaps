import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import type { Port } from '../api/types';
import { PortPicker } from './PortPicker';

const PORTS: Port[] = [
  { id: 1, name: 'Rotterdam', country: 'Netherlands', lat: 51.92, lng: 4.48 },
  { id: 2, name: 'Singapore', country: 'Singapore', lat: 1.26, lng: 103.84 },
];

afterEach(() => {
  cleanup();
});

describe('PortPicker', () => {
  it('prefills the current port and submits a typed port name', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn(async () => undefined);

    render(<PortPicker ports={PORTS} currentPortId={2} onSelect={onSelect} />);

    const input = screen.getByRole('combobox', { name: 'Next port' });
    expect(input).toHaveValue('Singapore, Singapore');

    await user.clear(input);
    await user.type(input, 'rotterdam');
    await user.click(screen.getByRole('button', { name: 'Set port' }));

    expect(onSelect).toHaveBeenCalledWith(PORTS[0]);
  });

  it('rejects a port that is not in the fixed list', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn(async () => undefined);

    render(<PortPicker ports={PORTS} currentPortId={null} onSelect={onSelect} />);

    await user.type(screen.getByRole('combobox', { name: 'Next port' }), 'Atlantis');
    await user.click(screen.getByRole('button', { name: 'Set port' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Type a port from the list');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('shows an API error when saving the port fails', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn(async () => {
      throw new ApiError('Port update failed', 500);
    });

    render(<PortPicker ports={PORTS} currentPortId={null} onSelect={onSelect} />);

    await user.type(screen.getByRole('combobox', { name: 'Next port' }), 'Rotterdam');
    await user.click(screen.getByRole('button', { name: 'Set port' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Port update failed');
  });
});
