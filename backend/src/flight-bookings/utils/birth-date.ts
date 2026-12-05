// Strict YYYY-MM-DD, a real calendar day, and not in the future. Pure (no Nest imports).
export function isPastCalendarDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const real =
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d;
  return real && date.getTime() <= Date.now();
}

// FLT-12(b): adult 12+, child 2-11, infant under 2. Ages are counted on the
// local departure date of the outbound flight (YYYY-MM-DD at the departure airport).
export type AgeBasedPassengerType = 'ADULT' | 'CHILD' | 'INFANT';

/** Whole years between two YYYY-MM-DD days (negative if born after `day`). */
export function ageOnDate(dateOfBirth: string, day: string): number {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export function passengerTypeForAge(age: number): AgeBasedPassengerType {
  if (age < 2) return 'INFANT';
  return age < 12 ? 'CHILD' : 'ADULT';
}

/** Null when the type fits the age on `day`, otherwise a message for a 400 response. */
export function passengerTypeMismatch(
  passenger: { type: string; dateOfBirth: string },
  day: string,
  position: number,
): string | null {
  const age = ageOnDate(passenger.dateOfBirth, day);
  const expected = passengerTypeForAge(age);
  if (passenger.type === expected) return null;
  return `Passenger ${position} is ${age} on the departure date ${day}, so the passenger type must be ${expected}, not ${passenger.type}`;
}
