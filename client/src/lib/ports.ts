import type { Port } from '../api/types';

export function portLabel(port: Port): string {
  return `${port.name}, ${port.country}`;
}

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function uniqueMatch(ports: Port[], predicate: (port: Port) => boolean): Port | undefined {
  const matches = ports.filter(predicate);
  return matches.length === 1 ? matches[0] : undefined;
}

export function findPort(query: string, ports: Port[]): Port | undefined {
  const value = normalize(query);
  if (!value) {
    return undefined;
  }

  return (
    ports.find((port) => normalize(port.name) === value) ??
    ports.find((port) => normalize(portLabel(port)) === value) ??
    uniqueMatch(ports, (port) => normalize(port.name).startsWith(value)) ??
    uniqueMatch(ports, (port) => normalize(port.name).includes(value))
  );
}
