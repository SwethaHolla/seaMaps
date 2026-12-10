import type { Response } from 'express';
import { config } from '../config';
import type { UserRole } from '../db/types';
import { signSessionToken } from './jwt';

export const SESSION_COOKIE = 'seamaps_session';

// Cross-site cookies (Vercel client -> Render server) need SameSite=None + Secure.
function isHttpsClient(): boolean {
  return config.CLIENT_URL.startsWith('https://');
}

function cookieOptions(): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'none' | 'lax';
  path: string;
} {
  const secure = isHttpsClient();
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
  };
}

function durationToMs(value: string): number | undefined {
  const match = /^(\d+)\s*([smhdw])$/.exec(value.trim());
  if (!match) {
    return undefined;
  }
  const units: Record<string, number> = {
    s: 1_000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
    w: 604_800_000,
  };
  return Number(match[1]) * units[match[2]];
}

export function setSessionCookie(res: Response, userId: number, role: UserRole): void {
  const token = signSessionToken(userId, role);
  const maxAge = durationToMs(config.JWT_EXPIRES_IN);
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), ...(maxAge ? { maxAge } : {}) });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}
