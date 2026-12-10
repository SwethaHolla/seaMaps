import { Router } from 'express';
import { updateMeSchema } from '../auth/schemas';
import { portExists } from '../db/ports';
import { findUserById, toPublicUser, updateUser } from '../db/users';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';
import { requireAuth } from '../middleware/require-auth';

export const meRouter = Router();

meRouter.use(requireAuth);

meRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = await findUserById(req.user!.id);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    res.json({ user: toPublicUser(user) });
  }),
);

meRouter.patch(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = updateMeSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const updates = parsed.data;
    if (updates.nextPortId !== undefined && updates.nextPortId !== null) {
      if (!(await portExists(updates.nextPortId))) {
        res.status(400).json({ error: 'Invalid input', fields: { nextPortId: ['Unknown port'] } });
        return;
      }
    }

    const user = await updateUser(req.user!.id, updates);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    res.json({ user: toPublicUser(user) });
  }),
);
