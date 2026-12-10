import { Router } from 'express';
import { z } from 'zod';
import { findPlaceById, listPlaces } from '../db/places';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';
import { requireAuth } from '../middleware/require-auth';

export const placesRouter = Router();

placesRouter.use(requireAuth);

const PLACE_CATEGORIES = ['cafe', 'restaurant', 'bar', 'attraction', 'supermarket'] as const;

const placesQuerySchema = z
  .object({
    portId: z.coerce.number().int().positive(),
    category: z.enum(PLACE_CATEGORIES).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    limit: z.coerce.number().int().positive().max(200).default(50),
  })
  .refine((query) => (query.lat === undefined) === (query.lng === undefined), {
    message: 'lat and lng must be provided together',
    path: ['lat'],
  });

const idParamSchema = z.object({ id: z.coerce.number().int().positive() });

placesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = placesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const places = await listPlaces(parsed.data);
    res.json({ places });
  }),
);

placesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const place = await findPlaceById(parsed.data.id);
    if (!place) {
      res.status(404).json({ error: 'Place not found' });
      return;
    }
    res.json({ place });
  }),
);
