import { rateLimit } from 'express-rate-limit';

// Default in-memory store: limits are per instance and reset on restart (single-instance deploy).
export const messageRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user?.id ?? 'anonymous'}`,
  handler: (_req, res) => {
    res.status(429).json({ error: 'Too many requests, try again later' });
  },
});
