import { cleanup, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithAuth } from '../test/auth';
import { jsonResponse } from '../test/http';
import { CrewPage } from './CrewPage';

function renderCrew() {
  return renderWithAuth(
    <Routes>
      <Route path="/crew/:id" element={<CrewPage />} />
    </Routes>,
    { route: '/crew/2' },
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CrewPage', () => {
  it('shows a friendly message when the profile is private', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(403, { error: 'Forbidden' })),
    );

    renderCrew();

    expect(await screen.findByText(/only view crew profiles/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /groups/i })).toHaveAttribute('href', '/groups');
  });

  it('shows the crew profile without an email address', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(200, {
          crew: {
            id: 2,
            name: 'Alex',
            vessel: 'MV Test',
            role: 'crew',
            next_port_name: 'Rotterdam',
          },
        }),
      ),
    );

    renderCrew();

    expect(await screen.findByRole('heading', { name: 'Alex' })).toBeInTheDocument();
    expect(screen.getByText('MV Test')).toBeInTheDocument();
    expect(screen.getByText('Rotterdam')).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });
});
