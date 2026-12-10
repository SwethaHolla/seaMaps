import { Router } from 'express';
import { clearSessionCookie, setSessionCookie } from '../auth/cookies';
import { hashPassword, verifyPassword } from '../auth/password';
import { loginSchema, signupSchema } from '../auth/schemas';
import { isUniqueViolation } from '../db/errors';
import { createUser, findUserByEmail, toPublicUser } from '../db/users';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';

export const authRouter = Router();

const INVALID_CREDENTIALS = 'Invalid email or password';

authRouter.post(
  '/signup',
  asyncHandler(async (req, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { email, password, name, vessel } = parsed.data;
    const passwordHash = await hashPassword(password);

    try {
      const user = await createUser({ email, passwordHash, name, vessel });
      setSessionCookie(res, user.id, user.role);
      res.status(201).json({ user: toPublicUser(user) });
    } catch (err) {
      if (isUniqueViolation(err)) {
        res.status(409).json({ error: 'Email already registered', fields: { email: ['Email already registered'] } });
        return;
      }
      throw err;
    }
  }),
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const { email, password } = parsed.data;
    const user = await findUserByEmail(email);
    if (!user) {
      res.status(401).json({ error: INVALID_CREDENTIALS });
      return;
    }

    const passwordMatches = await verifyPassword(password, user.password_hash);
    if (!passwordMatches) {
      res.status(401).json({ error: INVALID_CREDENTIALS });
      return;
    }

    setSessionCookie(res, user.id, user.role);
    res.json({ user: toPublicUser(user) });
  }),
);

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});
