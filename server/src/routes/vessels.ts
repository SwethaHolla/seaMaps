import { Router } from 'express';
import { z } from 'zod';
import { getShipByMmsi } from '../db/vessels';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';
import { requireAuth } from '../middleware/require-auth';

export const vesselsRouter = Router();

vesselsRouter.use(requireAuth);

const mmsiParamSchema = z.object({
  mmsi: z.string().regex(/^[0-9]{9}$/, 'MMSI must be 9 digits'),
});

vesselsRouter.get(
  '/:mmsi',
  asyncHandler(async (req, res) => {
    const parsed = mmsiParamSchema.safeParse(req.params);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const ship = await getShipByMmsi(parsed.data.mmsi);
    res.json({ ship });
  }),
);
