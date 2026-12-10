export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  redirectOnUnauthorized?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly fields?: Record<string, string[]>;

  constructor(message: string, status: number, fields?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fields = fields;
  }
}

function toApiUrl(path: string): string {
  if (path.startsWith('/api/')) {
    return path;
  }
  return path.startsWith('/') ? `/api${path}` : `/api/${path}`;
}

function redirectToLogin(): void {
  if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.assign('/login');
  }
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const url = toApiUrl(path);
  const hasBody = options.body !== undefined;

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    },
    body: hasBody ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = (await response.json().catch(() => null)) as
    | { error?: string; fields?: Record<string, string[]> }
    | null;

  if (!response.ok) {
    const isAuthEndpoint = url === '/api/auth/login' || url === '/api/auth/signup';
    if (response.status === 401 && options.redirectOnUnauthorized !== false && !isAuthEndpoint) {
      redirectToLogin();
    }
    throw new ApiError(
      data?.error ?? `Request failed with status ${response.status}`,
      response.status,
      data?.fields,
    );
  }

  return data as T;
}
