import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// GEN-05: page controls for the shared `Paginated<T>` response
// ({ items, total, page, pageSize, totalPages }, fixed page size 10).
//
// Links (keeps ?page= in the URL; works in Server Components):
//   <Pagination page={data.page} totalPages={data.totalPages}
//     getPageHref={(p) => pageHref("/hotels", params, p)} />
//
// Buttons (client-side state, in a "use client" component):
//   <Pagination page={page} totalPages={data.totalPages} onPageChange={setPage} />
//
// It renders nothing when everything fits on one page. It never fetches and has no
// page-size option: the backend decides the page size (10).
//
// This file has no "use client" and no hooks, so the link form can be rendered by a
// Server Component. Use `onPageChange` only from a client component.

type NavigationProps =
  | {
      /** URL of a page. Renders links. */
      getPageHref: (page: number) => string;
      onPageChange?: never;
    }
  | {
      /** Called with the chosen page. Renders buttons. */
      onPageChange: (page: number) => void;
      getPageHref?: never;
    };

export type PaginationProps = NavigationProps & {
  /** The current page (1-based), usually `data.page`. */
  page: number;
  /** `data.totalPages` from the backend. */
  totalPages: number;
  /** Disables the buttons, for example while the next page loads (button form only). */
  disabled?: boolean;
  /** Accessible name of the navigation landmark. Use a specific one when a page has two lists. */
  label?: string;
  className?: string;
};

export type PageItem = number | "gap";

/**
 * The page numbers to show: all of them up to 7 pages, otherwise the first, the last
 * and the neighbours of the current page, with "gap" for the hidden ones. A gap never
 * hides a single page (that page is shown instead), so the list keeps the same length.
 */
export function pageItems(current: number, totalPages: number): PageItem[] {
  const total = Math.max(0, Math.trunc(totalPages));
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const page = Math.min(Math.max(1, Math.trunc(current)), total);
  let start = Math.max(2, page - 1);
  let end = Math.min(total - 1, page + 1);
  if (page <= 4) {
    start = 2;
    end = 5;
  } else if (page >= total - 3) {
    start = total - 4;
    end = total - 1;
  }

  const items: PageItem[] = [1];
  if (start > 2) items.push("gap");
  for (let p = start; p <= end; p++) items.push(p);
  if (end < total - 1) items.push("gap");
  items.push(total);
  return items;
}

/**
 * Reads `?page=` safely: anything that is not a whole number of at least 1
 * ("0", "-2", "abc", "2.5", missing) becomes page 1.
 */
export function parsePageParam(value: string | string[] | null | undefined): number {
  const raw = (Array.isArray(value) ? value[0] : value)?.trim();
  if (!raw || !/^\d+$/.test(raw)) return 1;
  const page = Number(raw);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

type SearchParamsLike = URLSearchParams | Record<string, string | string[] | undefined> | null | undefined;

/**
 * The URL of `page`, keeping every other query parameter (search terms, filters).
 * Page 1 drops `?page=`, because the backend treats a missing page as page 1.
 *
 *   pageHref("/hotels", { city: "Cairo", page: "2" }, 3)   // "/hotels?city=Cairo&page=3"
 *   pageHref("/hotels", useSearchParams(), 1)               // "/hotels?city=Cairo"
 */
export function pageHref(pathname: string, searchParams: SearchParamsLike, page: number): string {
  const query = new URLSearchParams();
  if (searchParams instanceof URLSearchParams) {
    searchParams.forEach((value, key) => query.append(key, value));
  } else if (searchParams) {
    for (const [key, value] of Object.entries(searchParams)) {
      if (value === undefined) continue;
      for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
    }
  }
  query.delete("page");
  if (page > 1) query.set("page", String(Math.trunc(page)));
  const qs = query.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

const itemClass = "min-w-10 px-3";

export function Pagination({
  page,
  totalPages,
  getPageHref,
  onPageChange,
  disabled = false,
  label = "Pagination",
  className,
}: PaginationProps) {
  const total = Math.max(0, Math.trunc(totalPages));
  const requested = Math.max(1, Math.trunc(page) || 1);
  // A page past the end (for example ?page=99) shows no current page, and
  // "Previous" leads back to the last real page.
  const outOfRange = total >= 1 && requested > total;
  if (total <= 1 && !outOfRange) return null;

  const current = Math.min(requested, total);
  const previous = outOfRange ? total : current - 1;
  const next = outOfRange ? null : current < total ? current + 1 : null;

  function control(target: number | null, content: React.ReactNode, ariaLabel: string) {
    if (target === null || target < 1) {
      return (
        <span
          aria-disabled="true"
          className={cn(buttonVariants({ variant: "neutral" }), itemClass, "pointer-events-none opacity-50")}
        >
          {content}
        </span>
      );
    }
    if (getPageHref) {
      return (
        <Link href={getPageHref(target)} aria-label={ariaLabel} className={cn(buttonVariants({ variant: "neutral" }), itemClass)}>
          {content}
        </Link>
      );
    }
    return (
      <Button
        type="button"
        variant="neutral"
        className={itemClass}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => onPageChange?.(target)}
      >
        {content}
      </Button>
    );
  }

  return (
    <nav aria-label={label} className={cn("flex w-full flex-col items-center gap-3", className)}>
      <ul className="flex flex-wrap items-center justify-center gap-2">
        <li>
          {control(
            previous,
            <>
              <ChevronLeft aria-hidden="true" />
              Previous
            </>,
            "Previous page",
          )}
        </li>
        {pageItems(current, total).map((item, index) =>
          item === "gap" ? (
            <li key={`gap-${index}`} aria-hidden="true" className="hidden px-1 sm:block">
              …
            </li>
          ) : (
            <li key={item} className="hidden sm:block">
              {item === current && !outOfRange ? (
                <span
                  aria-current="page"
                  aria-label={`Page ${item}`}
                  className={cn(buttonVariants({ variant: "noShadow" }), itemClass)}
                >
                  {item}
                </span>
              ) : (
                control(item, item, `Page ${item}`)
              )}
            </li>
          ),
        )}
        <li>
          {control(
            next,
            <>
              Next
              <ChevronRight aria-hidden="true" />
            </>,
            "Next page",
          )}
        </li>
      </ul>
      {/* Small screens hide the page numbers and show where the user is instead. */}
      <p className="text-sm sm:hidden">{outOfRange ? `Page ${requested} does not exist` : `Page ${current} of ${total}`}</p>
    </nav>
  );
}
