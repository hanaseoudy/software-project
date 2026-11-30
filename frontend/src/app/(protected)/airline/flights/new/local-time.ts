// FLT-03 / GEN-06: the moderator types each time in that airport's local time
// ("2026-12-05T10:00", no zone); the backend stores it in UTC. To check "arrival after
// departure (compared in UTC)" and "departure in the past" before sending, the page
// turns an airport-local time into a UTC instant with Intl, so the check does not depend
// on the browser's own time zone. UX only: the backend makes the same checks (GEN-13).

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** The wall-clock parts of an instant in a time zone, as a UTC-based millisecond value. */
function wallClockMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
}

/**
 * "2026-12-05T10:00" in `timeZone` -> UTC milliseconds, or null when the text is not a
 * real date and time (for example 2026-02-30T10:00) or the time zone is unknown.
 */
export function localToUtcMs(local: string, timeZone: string): number | null {
  const match = LOCAL.exec(local);
  if (!match) return null;
  const [y, m, d, hh, mm] = match.slice(1).map(Number);
  const asIfUtc = Date.UTC(y, m - 1, d, hh, mm);
  const probe = new Date(asIfUtc);
  if (
    probe.getUTCFullYear() !== y ||
    probe.getUTCMonth() !== m - 1 ||
    probe.getUTCDate() !== d ||
    probe.getUTCHours() !== hh ||
    probe.getUTCMinutes() !== mm
  ) {
    return null;
  }
  try {
    // Two passes settle the offset, also across a daylight-saving change.
    let utc = asIfUtc - (wallClockMs(asIfUtc, timeZone) - asIfUtc);
    utc = asIfUtc - (wallClockMs(utc, timeZone) - utc);
    return utc;
  } catch {
    return null;
  }
}
