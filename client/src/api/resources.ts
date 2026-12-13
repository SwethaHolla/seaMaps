import { apiFetch } from './client';
import type {
  ChatRequest,
  ChatResponse,
  CreateGroupInput,
  CrewProfile,
  GroupDetail,
  GroupMessage,
  GroupSummary,
  MessagesResponse,
  MyGroup,
  Place,
  PlaceBase,
  Port,
  ShipPosition,
  UpdateGroupInput,
} from './types';

export async function getPorts(): Promise<Port[]> {
  const data = await apiFetch<{ ports: Port[] }>('/api/ports');
  return data.ports;
}

export async function getPlaces(
  portId: number,
  limit = 6,
  category?: string,
): Promise<Place[]> {
  const params = new URLSearchParams({ portId: String(portId), limit: String(limit) });
  if (category) {
    params.set('category', category);
  }
  const data = await apiFetch<{ places: Place[] }>(`/api/places?${params.toString()}`);
  return data.places;
}

export async function refreshPlaces(portId: number): Promise<Place[]> {
  const data = await apiFetch<{ places: Place[] }>('/api/places/refresh', {
    method: 'POST',
    body: { portId },
  });
  return data.places;
}

export async function getMyShip(): Promise<ShipPosition | null> {
  const data = await apiFetch<{ ship: ShipPosition | null }>('/api/me/ship');
  return data.ship;
}

export async function getShipByMmsi(mmsi: string): Promise<ShipPosition | null> {
  const data = await apiFetch<{ ship: ShipPosition | null }>(`/api/vessels/${mmsi}`);
  return data.ship;
}

export async function getPortVessels(portId: number): Promise<ShipPosition[]> {
  const data = await apiFetch<{ vessels: ShipPosition[] }>(`/api/ports/${portId}/vessels`);
  return data.vessels;
}

export async function getGroups(portId: number): Promise<GroupSummary[]> {
  const data = await apiFetch<{ groups: GroupSummary[] }>(`/api/groups?portId=${portId}`);
  return data.groups;
}

export async function getPlace(id: number): Promise<PlaceBase> {
  const data = await apiFetch<{ place: PlaceBase }>(`/api/places/${id}`);
  return data.place;
}

export async function getCrew(id: number): Promise<CrewProfile> {
  const data = await apiFetch<{ crew: CrewProfile }>(`/api/crew/${id}`);
  return data.crew;
}

export async function getGroup(id: number): Promise<GroupDetail> {
  return apiFetch<GroupDetail>(`/api/groups/${id}`);
}

export async function createGroup(input: CreateGroupInput): Promise<GroupSummary> {
  const data = await apiFetch<{ group: GroupSummary }>('/api/groups', {
    method: 'POST',
    body: input,
  });
  return data.group;
}

export async function updateGroup(id: number, input: UpdateGroupInput): Promise<GroupSummary> {
  const data = await apiFetch<{ group: GroupSummary }>(`/api/groups/${id}`, {
    method: 'PATCH',
    body: input,
  });
  return data.group;
}

export async function deleteGroup(id: number): Promise<void> {
  await apiFetch<void>(`/api/groups/${id}`, { method: 'DELETE' });
}

export async function joinGroup(id: number): Promise<void> {
  await apiFetch<void>(`/api/groups/${id}/members`, { method: 'POST', body: {} });
}

export async function leaveGroup(id: number): Promise<void> {
  await apiFetch<void>(`/api/groups/${id}/members`, { method: 'DELETE' });
}

export async function addPlaceToGroup(groupId: number, placeId: number): Promise<void> {
  await apiFetch<void>(`/api/groups/${groupId}/places`, {
    method: 'POST',
    body: { placeId },
  });
}

export async function sendChatMessage(input: ChatRequest): Promise<ChatResponse> {
  return apiFetch<ChatResponse>('/api/chat', { method: 'POST', body: input });
}

export interface MessageQuery {
  after?: number;
  before?: number;
  limit?: number;
}

export async function getGroupMessages(
  groupId: number,
  query: MessageQuery = {},
): Promise<MessagesResponse> {
  const params = new URLSearchParams();
  if (query.after !== undefined) params.set('after', String(query.after));
  if (query.before !== undefined) params.set('before', String(query.before));
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  const suffix = params.toString();
  return apiFetch<MessagesResponse>(
    `/api/groups/${groupId}/messages${suffix ? `?${suffix}` : ''}`,
  );
}

export async function sendGroupMessage(groupId: number, body: string): Promise<GroupMessage> {
  const data = await apiFetch<{ message: GroupMessage }>(`/api/groups/${groupId}/messages`, {
    method: 'POST',
    body: { body },
  });
  return data.message;
}

export async function markGroupRead(groupId: number, lastMessageId: number): Promise<void> {
  await apiFetch<void>(`/api/groups/${groupId}/read`, {
    method: 'POST',
    body: { lastMessageId },
  });
}

export async function getMyGroups(): Promise<MyGroup[]> {
  const data = await apiFetch<{ groups: MyGroup[] }>('/api/me/groups');
  return data.groups;
}
