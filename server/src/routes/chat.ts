import { Router } from 'express';
import { z } from 'zod';
import { buildSystemInstruction, renderReply } from '../ai/chat';
import { generateReply } from '../ai/gemini';
import { config } from '../config';
import { findNextPort, listChatPlaces } from '../db/chat';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';
import { chatRateLimit } from '../middleware/chat-rate-limit';
import { requireAuth } from '../middleware/require-auth';

export const chatRouter = Router();

chatRouter.use(requireAuth);
chatRouter.use(chatRateLimit);

const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().trim().min(1).max(2000),
      }),
    )
    .max(6)
    .default([]),
  placeId: z.number().int().positive().optional(),
});

const chatResponseSchema = z.object({
  reply: z.string().min(1).max(4000),
  places: z.array(
    z.object({
      id: z.number().int().positive(),
      name: z.string(),
      category: z.string(),
    }),
  ),
});

const UNAVAILABLE = 'Assistant unavailable, try again later';

chatRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    if (!config.ASSISTANT_ENABLED) {
      res.status(503).json({ error: UNAVAILABLE });
      return;
    }

    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const port = await findNextPort(req.user!.id);
    if (!port) {
      res.status(400).json({ error: 'Set your next port before asking the assistant' });
      return;
    }

    const { message, history, placeId } = parsed.data;
    const places = await listChatPlaces(port.id, port.lat, port.lng, placeId ?? null);

    let rawReply: string;
    try {
      rawReply = await generateReply(buildSystemInstruction(port.name, places), history, message);
    } catch {
      res.status(503).json({ error: UNAVAILABLE });
      return;
    }

    const rendered = renderReply(rawReply, places);
    if (rendered.unresolvedReferences > 0) {
      res.status(503).json({ error: UNAVAILABLE });
      return;
    }

    const result = chatResponseSchema.safeParse(rendered);
    if (!result.success) {
      res.status(503).json({ error: UNAVAILABLE });
      return;
    }

    res.json(result.data);
  }),
);
