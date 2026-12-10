export interface Port {
  id: number;
  name: string;
  country: string;
  lat: number;
  lng: number;
}

export interface PlaceBase {
  id: number;
  osm_id: string;
  port_id: number;
  name: string;
  category: string;
  lat: number;
  lng: number;
  address: string | null;
  opening_hours: string | null;
  fetched_at: string;
}

export interface Place extends PlaceBase {
  distance_km: number;
}

export interface GroupSummary {
  id: number;
  port_id: number;
  owner_id: number;
  name: string;
  description: string | null;
  meetup_at: string | null;
  created_at: string;
  member_count: number;
  is_member: boolean;
}

export interface GroupMember {
  id: number;
  name: string;
  vessel: string | null;
}

export interface GroupDetail {
  group: GroupSummary;
  members: GroupMember[];
  places: PlaceBase[];
}

export interface CreateGroupInput {
  portId: number;
  name: string;
  description?: string | null;
  meetupAt?: string | null;
}

export interface UpdateGroupInput {
  name?: string;
  description?: string | null;
  meetupAt?: string | null;
}

export interface CrewProfile {
  id: number;
  name: string;
  vessel: string | null;
  role: 'crew' | 'admin';
  next_port_name: string | null;
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface ChatPlaceReference {
  id: number;
  name: string;
  category: string;
}

export interface ChatRequest {
  message: string;
  history: ChatTurn[];
  placeId?: number;
}

export interface ChatResponse {
  reply: string;
  places: ChatPlaceReference[];
}
