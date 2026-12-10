import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeUser, renderWithAuth } from '../test/auth';
import { ProfilePage } from './ProfilePage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ProfilePage', () => {
  it('shows the email and saves name and vessel', async () => {
    const user = userEvent.setup();
    const updateMe = vi.fn(async () => makeUser({ name: 'New Name', vessel: 'New Vessel' }));

    renderWithAuth(<ProfilePage />, {
      user: makeUser({ name: 'Old Name', vessel: 'Old Vessel', email: 'crew@example.com' }),
      value: { updateMe },
    });

    expect(screen.getByText('crew@example.com')).toBeInTheDocument();

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'New Name');

    const vesselInput = screen.getByLabelText(/Vessel/);
    await user.clear(vesselInput);
    await user.type(vesselInput, 'New Vessel');

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(updateMe).toHaveBeenCalledWith({ name: 'New Name', vessel: 'New Vessel' });
    expect(await screen.findByText('Profile updated.')).toBeInTheDocument();
  });

  it('validates that the name is not empty', async () => {
    const user = userEvent.setup();
    const updateMe = vi.fn(async () => makeUser());

    renderWithAuth(<ProfilePage />, {
      user: makeUser({ name: 'Old Name' }),
      value: { updateMe },
    });

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(updateMe).not.toHaveBeenCalled();
  });
});
