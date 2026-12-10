import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ChatPlaceReference } from '../api/types';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function ReplyText({
  text,
  places,
}: {
  text: string;
  places: ChatPlaceReference[];
}) {
  const namedPlaces = places.filter((place) => place.name.length > 0);

  if (namedPlaces.length === 0) {
    return <span className="whitespace-pre-wrap">{text}</span>;
  }

  const byName = new Map(namedPlaces.map((place) => [place.name, place]));
  const pattern = new RegExp(
    namedPlaces
      .map((place) => place.name)
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join('|'),
    'g',
  );

  const segments: ReactNode[] = [];
  let cursor = 0;
  let match = pattern.exec(text);

  while (match !== null) {
    if (match.index > cursor) {
      segments.push(text.slice(cursor, match.index));
    }

    const place = byName.get(match[0]);
    if (place) {
      segments.push(
        <Link
          key={`${place.id}-${match.index}`}
          to={`/places/${place.id}`}
          className="font-medium text-cyan-300 underline-offset-2 hover:underline"
        >
          {match[0]}
        </Link>,
      );
    } else {
      segments.push(match[0]);
    }

    cursor = pattern.lastIndex;
    match = pattern.exec(text);
  }

  if (cursor < text.length) {
    segments.push(text.slice(cursor));
  }

  return <span className="whitespace-pre-wrap">{segments}</span>;
}
