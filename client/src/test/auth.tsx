import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AuthContext } from '../auth/context';
import type { AuthContextValue, AuthUser } from '../auth/types';
import { ChatProvider } from '../chat/ChatProvider';

export function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 1,
    email: 'demo@seamaps.app',
    name: 'Demo Crew',
    vessel: 'MV Horizon',
    vesselMmsi: null,
    role: 'crew',
    nextPortId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

interface RenderWithAuthOptions {
  user?: AuthUser | null;
  route?: string;
  value?: Partial<AuthContextValue>;
}

export function renderWithAuth(ui: ReactElement, options: RenderWithAuthOptions = {}) {
  const user = options.user === undefined ? makeUser() : options.user;

  const auth: AuthContextValue = {
    user,
    status: user ? 'authenticated' : 'anonymous',
    login: vi.fn(async () => makeUser()),
    signup: vi.fn(async () => makeUser()),
    logout: vi.fn(async () => undefined),
    updateMe: vi.fn(async () => makeUser()),
    ...options.value,
  };

  const result = render(
    <MemoryRouter initialEntries={[options.route ?? '/']}>
      <AuthContext.Provider value={auth}>
        <ChatProvider>{ui}</ChatProvider>
      </AuthContext.Provider>
    </MemoryRouter>,
  );

  return { ...result, auth };
}
