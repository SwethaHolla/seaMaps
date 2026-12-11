export type AliasMap = Map<string, number>;

export function normalizeDestination(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

export function matchDestination(
  raw: string | null | undefined,
  aliases: AliasMap,
): number | null {
  if (!raw) {
    return null;
  }

  const normalized = normalizeDestination(raw);
  if (!normalized) {
    return null;
  }

  const exact = aliases.get(normalized);
  if (exact !== undefined) {
    return exact;
  }

  // Multi-leg destinations such as "RTM>HAM" or "NLRTM-DEHAM" use the first leg.
  const [firstLeg] = normalized.split(' ');
  const firstLegMatch = aliases.get(firstLeg);
  return firstLegMatch ?? null;
}
