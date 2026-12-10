import type { Response } from 'express';
import type { ZodError } from 'zod';

export function sendValidationError(res: Response, error: ZodError): void {
  res.status(400).json({ error: 'Invalid input', fields: error.flatten().fieldErrors });
}
