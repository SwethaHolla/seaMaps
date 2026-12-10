import type { RequestHandler } from 'express';
import { SESSION_COOKIE } from '../auth/cookies';
import { verifySessionToken } from '../auth/jwt';
import type { AuthUser } from '../auth/types';

export const requireAuth: RequestHandler = (req, res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length === 0) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const user: AuthUser = { id: session.userId, role: session.role };
  req.user = user;
  next();
};
