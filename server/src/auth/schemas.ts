import { z } from 'zod';
import { passwordSchema } from './password';

export const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email').max(254);

export const nameSchema = z.string().trim().min(1, 'Name is required').max(100);

export const signupSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    name: nameSchema,
    vessel: z.string().trim().min(1).max(100).optional(),
  })
  .refine((data) => data.password.toLowerCase() !== data.email, {
    message: 'Password must not equal the email',
    path: ['password'],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const updateMeSchema = z.object({
  name: nameSchema.optional(),
  vessel: z.string().trim().min(1).max(100).nullable().optional(),
  vesselMmsi: z
    .string()
    .trim()
    .regex(/^[0-9]{9}$/, 'MMSI must be 9 digits')
    .nullable()
    .optional(),
  nextPortId: z.number().int().positive().nullable().optional(),
});
