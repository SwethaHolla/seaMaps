import { useEffect, useState } from 'react';
import type { DependencyList } from 'react';
import { ApiError } from '../api/client';

export type AsyncData<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string; code?: number }
  | { status: 'success'; data: T };

export function useAsyncData<T>(load: () => Promise<T>, deps: DependencyList): AsyncData<T> {
  const [state, setState] = useState<AsyncData<T>>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });

    load()
      .then((data) => {
        if (active) {
          setState({ status: 'success', data });
        }
      })
      .catch((err: unknown) => {
        if (!active) {
          return;
        }
        setState({
          status: 'error',
          message: err instanceof ApiError ? err.message : 'Something went wrong.',
          code: err instanceof ApiError ? err.status : undefined,
        });
      });

    return () => {
      active = false;
    };
    // The loader closure is intentionally refreshed only when callers change deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return state;
}
