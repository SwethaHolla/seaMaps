import type { UserRole } from '../db/types';

export interface AuthUser {
  id: number;
  role: UserRole;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express augments Request through a namespace.
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
