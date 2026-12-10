import { apiFetch } from './client';
import type {
  ChatRequest,
  ChatResponse,
  CreateGroupInput,
  CrewProfile,
  GroupDetail,
  GroupSummary,
  Place,
  PlaceBase,
  Port,
  UpdateGroupInput,
} from './types';

export async function getPorts(): Promise<Port[]> {
  const data = await apiFetch<{ ports: Port[] }>('/api/ports');
  return data.ports;
}

export async function getPlaces(portId: number, limit = 6): Promise<Place[]> {
  const data = await apiFetch<{ places: Place[] }>(
    `/api/places?portId=${portId}&limit=${limit}`,
  );
  return data.places;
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
