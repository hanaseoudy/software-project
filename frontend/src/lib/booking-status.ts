export const BOOKING_STATUSES = [
  "Pending Payment",
  "Confirmed",
  "Completed",
  "Expired",
  "Cancelled",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

// Turns "PENDING_PAYMENT", "pending-payment" or "Pending Payment" into the official label.
// Returns null when the value is not one of the five GEN-11 statuses.
export function toBookingStatus(raw: string): BookingStatus | null {
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ");
  return (
    BOOKING_STATUSES.find((status) => status.toLowerCase() === key) ?? null
  );
}
