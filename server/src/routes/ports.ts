import { Router } from 'express';
import { listPorts } from '../db/ports';
import { asyncHandler } from '../lib/async-handler';
import { requireAuth } from '../middleware/require-auth';

export const portsRouter = Router();

portsRouter.use(requireAuth);

portsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const ports = await listPorts();
    res.json({ ports });
  }),
);
