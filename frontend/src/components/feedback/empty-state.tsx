import { Inbox, SearchX, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

// GEN-04: a friendly message when a list or a search has no results.
//
//   if (data.items.length === 0) return <EmptyState />;                       // "Nothing here yet"
//   <EmptyState variant="search" action={<Button onClick={clear}>Clear filters</Button>} />
//   <EmptyState title="No itineraries yet" message="Plan your first trip."
//     action={<Link href="/itineraries/new" className={buttonVariants()}>Create itinerary</Link>} />
//
// Show it only after the list has loaded successfully with zero items: use
// LoadingState while loading and ErrorState when the request failed, never this.
// No "use client" and no hooks, so Server Components can render it too.

export interface EmptyStateProps {
  /** "list" for an empty list, "search" when a search or filter found nothing. Sets the default text and icon. */
  variant?: "list" | "search";
  /** Overrides the default title. */
  title?: string;
  /** Overrides the default message. */
  message?: string;
  /** A lucide-react icon. Decorative: hidden from screen readers. */
  icon?: LucideIcon;
  /** A way forward, e.g. a "Clear filters" button or a "Create itinerary" link. */
  action?: React.ReactNode;
  /** Use 3 when the empty state sits under a section's h2. Defaults to 2. */
  headingLevel?: 2 | 3;
  className?: string;
}

const DEFAULTS = {
  list: { title: "Nothing here yet", message: "When there is something to show, you'll see it here.", icon: Inbox },
  search: { title: "No results found", message: "Try different search terms or remove some filters.", icon: SearchX },
} as const;

export function EmptyState({ variant = "list", title, message, icon, action, headingLevel = 2, className }: EmptyStateProps) {
  const defaults = DEFAULTS[variant];
  const Icon = icon ?? defaults.icon;
  const Heading = headingLevel === 3 ? "h3" : "h2";

  return (
    <div
      role="status"
      className={cn(
        "mx-auto flex w-full max-w-lg flex-col items-center gap-4 rounded-base border-2 border-border bg-background p-6 text-center shadow-shadow",
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-full border-2 border-border bg-secondary-background text-foreground">
        <Icon aria-hidden="true" className="size-6" />
      </span>
      <Heading className="text-2xl">{title ?? defaults.title}</Heading>
      <p>{message ?? defaults.message}</p>
      {action && <div className="flex flex-wrap items-center justify-center gap-3">{action}</div>}
    </div>
  );
}
