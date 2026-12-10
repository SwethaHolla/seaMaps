import type { RequestHandler } from 'express';
import type { UserRole } from '../db/types';
import '../auth/types';

export function requireRole(role: UserRole): RequestHandler {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (req.user.role !== role) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };
}
