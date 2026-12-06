import { Badge } from "@/components/ui/badge";

import { statusLabel } from "./account-types";

// One colour per account status, from the GEN-17 palette tokens only.
const STATUS_STYLES: Record<string, string> = {
  active: "bg-sage text-foreground",
  suspended: "bg-terracotta text-foreground",
  deactivated: "bg-cream text-foreground",
};

export function AccountStatusBadge({ status }: { status: string }) {
  const style = STATUS_STYLES[status];
  if (!style) return <Badge variant="neutral">{status}</Badge>;
  return <Badge className={style}>{statusLabel(status)}</Badge>;
}
