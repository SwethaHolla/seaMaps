import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChatPlaceReference } from '../api/types';
import { ReplyText } from './ReplyText';

function renderReply(text: string, places: ChatPlaceReference[]) {
  return render(
    <MemoryRouter>
      <ReplyText text={text} places={places} />
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe('ReplyText', () => {
  it('renders plain text when the reply references no places', () => {
    renderReply('Nothing nearby right now.', []);
    expect(screen.getByText('Nothing nearby right now.')).toBeInTheDocument();
  });

  it('turns each referenced place into a link', () => {
    renderReply('Try Near Cafe or Harbour Bar.', [
      { id: 5, name: 'Near Cafe', category: 'cafe' },
      { id: 6, name: 'Harbour Bar', category: 'bar' },
    ]);

    expect(screen.getByRole('link', { name: 'Near Cafe' })).toHaveAttribute('href', '/places/5');
    expect(screen.getByRole('link', { name: 'Harbour Bar' })).toHaveAttribute(
      'href',
      '/places/6',
    );
  });

  it('prefers longer names so overlapping names are not split', () => {
    renderReply('Cafe Central is open.', [
      { id: 1, name: 'Cafe', category: 'cafe' },
      { id: 2, name: 'Cafe Central', category: 'cafe' },
    ]);

    expect(screen.getByRole('link', { name: 'Cafe Central' })).toHaveAttribute(
      'href',
      '/places/2',
    );
    expect(screen.queryByRole('link', { name: 'Cafe' })).not.toBeInTheDocument();
  });

  it('treats regular-expression characters in place names literally', () => {
    renderReply('Meet at Bar (Docks).', [
      { id: 3, name: 'Bar (Docks)', category: 'bar' },
    ]);

    expect(screen.getByRole('link', { name: 'Bar (Docks)' })).toHaveAttribute(
      'href',
      '/places/3',
    );
  });

  it('links every occurrence of a place name', () => {
    renderReply('Near Cafe first, then Near Cafe again.', [
      { id: 5, name: 'Near Cafe', category: 'cafe' },
    ]);

    expect(screen.getAllByRole('link', { name: 'Near Cafe' })).toHaveLength(2);
  });
});
