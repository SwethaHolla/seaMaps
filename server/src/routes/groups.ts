import { Router } from 'express';
import { z } from 'zod';
import {
  addGroupPlace,
  addMember,
  createGroupWithOwner,
  deleteGroup,
  findGroupById,
  findGroupSummary,
  isMember,
  listGroupMembers,
  listGroupPlaces,
  listGroups,
  removeMember,
  updateGroup,
} from '../db/groups';
import {
  createMessage,
  listGroupMessages,
  listMessageReaders,
  markGroupRead,
  messageBelongsToGroup,
} from '../db/messages';
import { findPlaceById } from '../db/places';
import { portExists } from '../db/ports';
import { asyncHandler } from '../lib/async-handler';
import { sendValidationError } from '../lib/validation';
import { messageRateLimit } from '../middleware/message-rate-limit';
import { requireAuth } from '../middleware/require-auth';

export const groupsRouter = Router();

groupsRouter.use(requireAuth);

const idParamSchema = z.object({ id: z.coerce.number().int().positive() });

const listQuerySchema = z.object({ portId: z.coerce.number().int().positive() });

const descriptionSchema = z.string().trim().min(1).max(1000);
const meetupAtSchema = z.coerce.date();

const createGroupSchema = z.object({
  portId: z.coerce.number().int().positive(),
  name: z.string().trim().min(1, 'Name is required').max(100),
  description: descriptionSchema.nullable().optional(),
  meetupAt: meetupAtSchema.nullable().optional(),
});

const updateGroupSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(100).optional(),
    description: descriptionSchema.nullable().optional(),
    meetupAt: meetupAtSchema.nullable().optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.description !== undefined || data.meetupAt !== undefined,
    { message: 'Provide at least one field to update' },
  );

const addPlaceSchema = z.object({ placeId: z.coerce.number().int().positive() });

const messagesQuerySchema = z.object({
  after: z.coerce.number().int().positive().optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

const messageBodySchema = z.object({
  body: z.string().trim().min(1, 'Message is required').max(1000),
});

const markReadSchema = z.object({ lastMessageId: z.coerce.number().int().positive() });

groupsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = listQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const groups = await listGroups(parsed.data.portId, req.user!.id);
    res.json({ groups });
  }),
);

groupsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const parsed = createGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const data = parsed.data;
    if (!(await portExists(data.portId))) {
      res.status(400).json({ error: 'Invalid input', fields: { portId: ['Unknown port'] } });
      return;
    }

    const group = await createGroupWithOwner({ ...data, ownerId: req.user!.id });
    res.status(201).json({ group });
  }),
);

groupsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const group = await findGroupSummary(parsed.data.id, req.user!.id);
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }

    // Only members may see the crew list; places stay visible so non-members can still join.
    const [members, places] = await Promise.all([
      group.is_member ? listGroupMembers(group.id) : Promise.resolve([]),
      listGroupPlaces(group.id),
    ]);
    res.json({ group, members, places });
  }),
);

groupsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const params = idParamSchema.safeParse(req.params);
    if (!params.success) {
      sendValidationError(res, params.error);
      return;
    }
    const body = updateGroupSchema.safeParse(req.body);
    if (!body.success) {
      sendValidationError(res, body.error);
      return;
    }

    const groupId = params.data.id;
    const existing = await findGroupById(groupId);
    if (!existing) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    if (existing.owner_id !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const updated = await updateGroup(groupId, body.data);
    if (!updated) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    const summary = await findGroupSummary(groupId, req.user!.id);
    res.json({ group: summary ?? { ...updated, member_count: 0, is_member: true } });
  }),
);

groupsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const existing = await findGroupById(parsed.data.id);
    if (!existing) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    if (existing.owner_id !== req.user!.id) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    await deleteGroup(parsed.data.id);
    res.status(204).end();
  }),
);

groupsRouter.post(
  '/:id/members',
  asyncHandler(async (req, res) => {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const groupId = parsed.data.id;
    const group = await findGroupById(groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }

    await addMember(groupId, req.user!.id);
    res.status(204).end();
  }),
);

groupsRouter.delete(
  '/:id/members',
  asyncHandler(async (req, res) => {
    const parsed = idParamSchema.safeParse(req.params);
    if (!parsed.success) {
      sendValidationError(res, parsed.error);
      return;
    }

    const groupId = parsed.data.id;
    const group = await findGroupById(groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    if (group.owner_id === req.user!.id) {
      res.status(403).json({ error: 'Owner cannot leave the group' });
      return;
    }

    const removed = await removeMember(groupId, req.user!.id);
    if (!removed) {
      res.status(404).json({ error: 'Not a member' });
      return;
    }
    res.status(204).end();
  }),
);

groupsRouter.post(
  '/:id/places',
  asyncHandler(async (req, res) => {
    const params = idParamSchema.safeParse(req.params);
    if (!params.success) {
      sendValidationError(res, params.error);
      return;
    }
    const body = addPlaceSchema.safeParse(req.body);
    if (!body.success) {
      sendValidationError(res, body.error);
      return;
    }

    const groupId = params.data.id;
    const group = await findGroupById(groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    if (!(await isMember(groupId, req.user!.id))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const place = await findPlaceById(body.data.placeId);
    if (!place || place.port_id !== group.port_id) {
      res
        .status(400)
        .json({ error: 'Invalid input', fields: { placeId: ['Place is not at this port'] } });
      return;
    }

    await addGroupPlace(groupId, place.id, req.user!.id);
    res.status(204).end();
  }),
);

groupsRouter.get(
  '/:id/messages',
  asyncHandler(async (req, res) => {
    const params = idParamSchema.safeParse(req.params);
    if (!params.success) {
      sendValidationError(res, params.error);
      return;
    }
    const query = messagesQuerySchema.safeParse(req.query);
    if (!query.success) {
      sendValidationError(res, query.error);
      return;
    }

    const groupId = params.data.id;
    const group = await findGroupById(groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    if (!(await isMember(groupId, req.user!.id))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const [{ messages, hasMore }, readers] = await Promise.all([
      listGroupMessages(groupId, query.data),
      listMessageReaders(groupId),
    ]);
    res.json({ messages, readers, hasMore });
  }),
);

groupsRouter.post(
  '/:id/messages',
  messageRateLimit,
  asyncHandler(async (req, res) => {
    const params = idParamSchema.safeParse(req.params);
    if (!params.success) {
      sendValidationError(res, params.error);
      return;
    }
    const body = messageBodySchema.safeParse(req.body);
    if (!body.success) {
      sendValidationError(res, body.error);
      return;
    }

    const groupId = params.data.id;
    const group = await findGroupById(groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    if (!(await isMember(groupId, req.user!.id))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const message = await createMessage(groupId, req.user!.id, body.data.body);
    res.status(201).json({ message });
  }),
);

groupsRouter.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const params = idParamSchema.safeParse(req.params);
    if (!params.success) {
      sendValidationError(res, params.error);
      return;
    }
    const body = markReadSchema.safeParse(req.body);
    if (!body.success) {
      sendValidationError(res, body.error);
      return;
    }

    const groupId = params.data.id;
    const group = await findGroupById(groupId);
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }
    if (!(await isMember(groupId, req.user!.id))) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    if (!(await messageBelongsToGroup(body.data.lastMessageId, groupId))) {
      res.status(400).json({
        error: 'Invalid input',
        fields: { lastMessageId: ['Message does not belong to this group'] },
      });
      return;
    }

    await markGroupRead(groupId, req.user!.id, body.data.lastMessageId);
    res.status(204).end();
  }),
);
