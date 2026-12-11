import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { AuthProvider } from './auth/AuthProvider';
import { ChatProvider } from './chat/ChatProvider';

interface AuthUserFixture {
  id: number;
  email: string;
  name: string;
  vessel: string | null;
  vesselMmsi: string | null;
  role: 'crew' | 'admin';
  nextPortId: number | null;
  createdAt: string;
}

const DEMO_USER: AuthUserFixture = {
  id: 1,
  email: 'demo@seamaps.app',
  name: 'Demo Crew',
  vessel: 'MV Horizon',
  vesselMmsi: null,
  role: 'crew',
  nextPortId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

type FetchHandler = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function renderAt(path: string, handler: FetchHandler) {
  const fetchMock = vi.fn(handler);
  vi.stubGlobal('fetch', fetchMock);

  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <ChatProvider>
          <App />
        </ChatProvider>
      </AuthProvider>
    </MemoryRouter>,
  );

  return fetchMock;
}

const anonymousMe: FetchHandler = async (input) => {
  if (String(input) === '/api/me') {
    return jsonResponse(401, { error: 'Authentication required' });
  }
  return jsonResponse(500, { error: 'Unexpected request' });
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('shows the signup password rules inline', async () => {
    const user = userEvent.setup();
    renderAt('/signup', anonymousMe);

    expect(await screen.findByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(screen.getByText('At least 8 characters')).toBeInTheDocument();
    expect(screen.getByText('At least one letter')).toBeInTheDocument();
    expect(screen.getByText('At least one number')).toBeInTheDocument();
    expect(screen.getByText('Different from your email')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Password'), 'abcdefgh');
    const numberRule = screen.getByText('At least one number').closest('li');
    expect(numberRule).toHaveTextContent('Not met:');

    await user.type(screen.getByLabelText('Password'), '1');
    expect(screen.getByText('At least one number').closest('li')).toHaveTextContent('Met:');
  });

  it('shows the login error message', async () => {
    const user = userEvent.setup();
    renderAt('/login', async (input, init) => {
      if (String(input) === '/api/me') {
        return jsonResponse(401, { error: 'Authentication required' });
      }
      if (String(input) === '/api/auth/login' && init?.method === 'POST') {
        return jsonResponse(401, { error: 'Invalid email or password' });
      }
      return jsonResponse(500, { error: 'Unexpected request' });
    });

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Email'), 'crew@example.com');
    await user.type(screen.getByLabelText('Password'), 'WrongPass1');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  it('redirects protected routes to login when anonymous', async () => {
    renderAt('/groups', anonymousMe);

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Groups' })).not.toBeInTheDocument();
  });

  it('logs in with the demo account', async () => {
    const user = userEvent.setup();
    const fetchMock = renderAt('/login', async (input, init) => {
      if (String(input) === '/api/me') {
        return jsonResponse(401, { error: 'Authentication required' });
      }
      if (String(input) === '/api/auth/login' && init?.method === 'POST') {
        return jsonResponse(200, { user: DEMO_USER });
      }
      return jsonResponse(500, { error: 'Unexpected request' });
    });

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try the demo account' }));

    expect(await screen.findByRole('heading', { name: 'Next port' })).toBeInTheDocument();
    const loginCall = fetchMock.mock.calls.find(([url]) => String(url) === '/api/auth/login');
    expect(loginCall).toBeDefined();
    expect(JSON.parse(String(loginCall?.[1]?.body))).toEqual({
      email: 'demo@seamaps.app',
      password: 'seamaps123',
    });
  });

  it('logs out from the layout', async () => {
    const user = userEvent.setup();
    const fetchMock = renderAt('/', async (input) => {
      if (String(input) === '/api/me') {
        return jsonResponse(200, { user: DEMO_USER });
      }
      if (String(input) === '/api/auth/logout') {
        return jsonResponse(204, null);
      }
      return jsonResponse(500, { error: 'Unexpected request' });
    });

    expect(await screen.findByRole('heading', { name: 'Next port' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Log out' })[0]);

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url) === '/api/auth/logout')).toBe(true);
  });
});
