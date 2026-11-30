import { Badge } from "@/components/ui/badge";
import { toBookingStatus, type BookingStatus } from "@/lib/booking-status";

// One colour per status, from the GEN-17 palette tokens only.
const STATUS_STYLES: Record<BookingStatus, string> = {
  "Pending Payment": "bg-mustard text-foreground",
  Confirmed: "bg-sage text-foreground",
  Completed: "bg-burgundy text-cream",
  Expired: "bg-cream text-foreground",
  Cancelled: "bg-terracotta text-foreground",
};

export function BookingStatusBadge({ status }: { status: string }) {
  const known = toBookingStatus(status);
  if (!known) return <Badge variant="neutral">{status}</Badge>;
  return <Badge className={STATUS_STYLES[known]}>{known}</Badge>;
}
