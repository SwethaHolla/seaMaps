import { z } from 'zod';

try {
  process.loadEnvFile();
} catch {
  // No .env file is present; rely on variables from the process environment.
}

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  GEMINI_API_KEY: z.string().min(1),
  GEMINI_MODEL: z.string().min(1),
  CLIENT_URL: z.string().url(),
  PORT: z.coerce.number().int().positive().default(4000),
  DEMO_VESSEL_MMSIS: z.string().optional(),
  LATLNG_API_KEY: z.string().min(1).optional(),
  GOOGLE_PLACES_API_KEY: z.string().min(1).optional(),
  ASSISTANT_ENABLED: z
    .string()
    .optional()
    .transform((value) => value === 'true'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:');
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;
