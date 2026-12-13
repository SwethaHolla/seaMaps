import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config';
import { fetchCafesAndRestaurants, searchPointsForPort } from '../db/place-sources';
import { findPlaceById, listPlaces, upsertPlaces } from '../db/places';
import { findPortById } from '../db/ports';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';
import { placesRefreshRateLimit } from '../middleware/places-refresh-rate-limit';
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

const refreshBodySchema = z.object({ portId: z.coerce.number().int().positive() });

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

placesRouter.post(
  '/refresh',
  placesRefreshRateLimit,
  asyncHandler(async (req, res) => {
    const parsed = refreshBodySchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const latLngKey = config.LATLNG_API_KEY;
    if (!latLngKey) {
      res.status(503).json({ error: 'Place sources unavailable, try again later' });
      return;
    }

    const port = await findPortById(parsed.data.portId);
    if (!port) {
      res.status(404).json({ error: 'Port not found' });
      return;
    }

    const fetched = await fetchCafesAndRestaurants(searchPointsForPort(port), {
      latLngKey,
      googlePlacesKey: config.GOOGLE_PLACES_API_KEY ?? null,
    });
    if (fetched.length > 0) {
      await upsertPlaces(port.id, fetched);
    }

    const places = await listPlaces({ portId: port.id, limit: 200 });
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
