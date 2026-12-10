import { rateLimit } from 'express-rate-limit';

// Default in-memory store: limits are per instance and reset on restart (single-instance deploy).
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: 'Too many requests, try again later' });
  },
});
