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

export interface ShipPosition {
  mmsi: string;
  name: string | null;
  lat: number;
  lng: number;
  sog: number | null;
  cog: number | null;
  heading: number | null;
  updatedAt: string;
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

export interface GroupMessage {
  id: number;
  senderId: number;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface MessageReader {
  userId: number;
  name: string;
  lastReadMessageId: number | null;
}

export interface MessagesResponse {
  messages: GroupMessage[];
  readers: MessageReader[];
  hasMore: boolean;
}

export interface MyGroupLastMessage {
  id: number;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface MyGroup {
  id: number;
  name: string;
  portName: string;
  portTimezone: string;
  meetupAt: string | null;
  memberCount: number;
  unreadCount: number;
  lastMessage: MyGroupLastMessage | null;
}
