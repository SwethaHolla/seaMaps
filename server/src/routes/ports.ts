import { Router } from 'express';
import { z } from 'zod';
import { listPortVessels } from '../db/port-vessels';
import { listPorts, portExists } from '../db/ports';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';
import { requireAuth } from '../middleware/require-auth';

export const portsRouter = Router();

portsRouter.use(requireAuth);

const idParamSchema = z.object({ id: z.coerce.number().int().positive() });

portsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const ports = await listPorts();
    res.json({ ports });
  }),
);

portsRouter.get(
  '/:id/vessels',
  asyncHandler(async (req, res) => {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    if (!(await portExists(parsed.data.id))) {
      res.status(404).json({ error: 'Port not found' });
      return;
    }

    const vessels = await listPortVessels(parsed.data.id);
    res.json({ vessels });
  }),
);
