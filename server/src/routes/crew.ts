import { Router } from 'express';
import { z } from 'zod';
import { findCrewProfile, sharesGroup } from '../db/crew';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';
import { requireAuth } from '../middleware/require-auth';

export const crewRouter = Router();

crewRouter.use(requireAuth);

const idParamSchema = z.object({ id: z.coerce.number().int().positive() });

crewRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const crewId = parsed.data.id;
    const requesterId = req.user!.id;

    if (crewId !== requesterId && !(await sharesGroup(requesterId, crewId))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const crew = await findCrewProfile(crewId);
    if (!crew) {
      res.status(404).json({ error: 'Crew member not found' });
      return;
    }
    res.json({ crew });
  }),
);
