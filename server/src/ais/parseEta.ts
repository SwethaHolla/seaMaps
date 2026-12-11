export interface AisEta {
  Month: number;
  Day: number;
  Hour: number;
  Minute: number;
}

const PAST_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

export function parseEta(eta: AisEta | null | undefined, now: Date = new Date()): Date | null {
  if (!eta) {
    return null;
  }

  const { Month, Day, Hour, Minute } = eta;
  if (
    !Number.isInteger(Month) ||
    !Number.isInteger(Day) ||
    !Number.isInteger(Hour) ||
    !Number.isInteger(Minute)
  ) {
    return null;
  }

  // AIS uses 0/24/60 to mean "not available", so anything out of range is invalid.
  if (Month < 1 || Month > 12 || Day < 1 || Day > 31 || Hour < 0 || Hour > 23 || Minute < 0 || Minute > 59) {
    return null;
  }

  const year = now.getUTCFullYear();
  let date = new Date(Date.UTC(year, Month - 1, Day, Hour, Minute, 0, 0));

  // Reject impossible calendar dates (for example 31 February) that Date.UTC would roll over.
  if (date.getUTCMonth() !== Month - 1 || date.getUTCDate() !== Day) {
    return null;
  }

  if (now.getTime() - date.getTime() > PAST_GRACE_MS) {
    date = new Date(Date.UTC(year + 1, Month - 1, Day, Hour, Minute, 0, 0));
  }

  return date;
}
