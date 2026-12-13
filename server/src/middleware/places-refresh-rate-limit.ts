import { rateLimit } from 'express-rate-limit';

// Default in-memory store: limits are per instance and reset on restart (single-instance deploy).
export const placesRefreshRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user?.id ?? 'anonymous'}`,
  handler: (_req, res) => {
    res.status(429).json({ error: 'Too many requests, try again later' });
  },
});
