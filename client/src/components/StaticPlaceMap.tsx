import { MapContainer, Marker, TileLayer } from 'react-leaflet';
import type { PlaceBase } from '../api/types';
import { categoryMarkerIcon, TILE_ATTRIBUTION, TILE_URL } from '../lib/map';

export function StaticPlaceMap({ place }: { place: PlaceBase }) {
  return (
    <MapContainer
      center={[place.lat, place.lng]}
      zoom={15}
      className="h-56 w-full rounded-2xl"
      scrollWheelZoom={false}
      dragging={false}
      zoomControl={false}
    >
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
      <Marker position={[place.lat, place.lng]} icon={categoryMarkerIcon(place.category)} />
    </MapContainer>
  );
}
