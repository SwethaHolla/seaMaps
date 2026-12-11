export type UserRole = 'crew' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  vessel: string | null;
  vesselMmsi: string | null;
  role: UserRole;
  nextPortId: number | null;
  createdAt: string;
}

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface LoginInput {
  email: string;
  password: string;
}

export interface SignupInput {
  name: string;
  email: string;
  password: string;
  vessel?: string;
}

export interface UpdateMeInput {
  name?: string;
  vessel?: string | null;
  vesselMmsi?: string | null;
  nextPortId?: number | null;
}

export interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  login: (input: LoginInput) => Promise<AuthUser>;
  signup: (input: SignupInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  updateMe: (input: UpdateMeInput) => Promise<AuthUser>;
}
