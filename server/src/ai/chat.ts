import type { ChatPlace } from '../db/chat';

export interface ReplyPlace {
  id: number;
  name: string;
  category: string;
}

export interface RenderedReply {
  reply: string;
  places: ReplyPlace[];
  unresolvedReferences: number;
}

const PLACE_REFERENCE = /\[#(\d+)\]/g;
const LEFTOVER_REFERENCE = /\[#[^\]]*\]/g;

export function buildSystemInstruction(portName: string, places: ChatPlace[]): string {
  const list =
    places.length === 0
      ? 'No places are available right now.'
      : places
          .map((place, index) => {
            const hours = place.opening_hours ? `, hours: ${place.opening_hours}` : '';
            return `${index + 1}. ${place.name} (${place.category}, ${place.distance_km.toFixed(1)} km away${hours})`;
          })
          .join('\n');

  return [
    `You are SeaMaps, a shore-leave assistant for ship crew at ${portName}.`,
    'Recommend only places from the numbered list below. Refer to every place as [#n] using its list number, for example [#1]. Never type a place name yourself and never invent or mention places that are not on the list.',
    "If the user asks about something that is not on the list, say you don't have it.",
    'Keep every answer under 120 words.',
    'Do not give medical, legal, or safety-critical advice.',
    '',
    'Numbered places:',
    list,
  ].join('\n');
}

// Swap [#n] references for place names and collect the referenced places for the client.
export function renderReply(raw: string, places: ChatPlace[]): RenderedReply {
  const referenced: ReplyPlace[] = [];
  const seen = new Set<number>();
  let unresolvedReferences = 0;

  const replaced = raw.replace(PLACE_REFERENCE, (_match, digits: string) => {
    const place = places[Number(digits) - 1];
    if (!place) {
      unresolvedReferences += 1;
      return '';
    }
    if (!seen.has(place.id)) {
      seen.add(place.id);
      referenced.push({ id: place.id, name: place.name, category: place.category });
    }
    return place.name;
  });

  // Enforce at the boundary: names only enter the reply through resolved references.
  // A model can still type a fabricated name in free prose; the prompt forbids it and
  // only `places` is trusted for links, but fully preventing that needs constrained decoding.
  const reply = replaced.replace(LEFTOVER_REFERENCE, '').trim();

  return { reply, places: referenced, unresolvedReferences };
}
