import jwt from 'jsonwebtoken';
import { config } from '../config';
import type { UserRole } from '../db/types';

export interface SessionToken {
  userId: number;
  role: UserRole;
}

export function signSessionToken(userId: number, role: UserRole): string {
  return jwt.sign({ role }, config.JWT_SECRET, {
    algorithm: 'HS256',
    subject: String(userId),
    expiresIn: config.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifySessionToken(token: string): SessionToken | null {
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof decoded === 'string') {
      return null;
    }

    const userId = Number(decoded.sub);
    const role = decoded.role;
    if (!Number.isInteger(userId) || (role !== 'crew' && role !== 'admin')) {
      return null;
    }

    return { userId, role };
  } catch {
    return null;
  }
}
