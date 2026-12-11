export type UserRole = 'crew' | 'admin';

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  vessel: string | null;
  role: UserRole;
  next_port_id: number | null;
  vessel_mmsi: string | null;
  override_destination_raw: string | null;
  created_at: Date;
}

export interface PortRow {
  id: number;
  name: string;
  country: string;
  lat: number;
  lng: number;
}

export interface PlaceRow {
  id: number;
  osm_id: string;
  port_id: number;
  name: string;
  category: string;
  lat: number;
  lng: number;
  address: string | null;
  opening_hours: string | null;
  fetched_at: Date;
}

export interface GroupRow {
  id: number;
  port_id: number;
  owner_id: number;
  name: string;
  description: string | null;
  meetup_at: Date | null;
  created_at: Date;
}

export interface MessageRow {
  id: number;
  group_id: number;
  sender_id: number;
  body: string;
  created_at: Date;
}
