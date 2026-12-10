import type { RequestHandler } from 'express';
import { config } from '../config';

const STATE_CHANGING = new Set(['POST', 'PATCH', 'DELETE']);

export const checkOriginAndContentType: RequestHandler = (req, res, next) => {
  if (!STATE_CHANGING.has(req.method)) {
    next();
    return;
  }

  if (req.get('origin') !== config.CLIENT_URL) {
    res.status(403).json({ error: 'Invalid origin' });
    return;
  }

  const hasBody =
    req.headers['transfer-encoding'] !== undefined || Number(req.headers['content-length'] ?? 0) > 0;
  if (hasBody && !req.is('application/json')) {
    res.status(415).json({ error: 'Content-Type must be application/json' });
    return;
  }

  next();
};
