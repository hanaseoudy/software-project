"use client";

// HTL-20: Upcoming / Past / Cancelled tabs with the size of each group (the backend's counts,
// once loaded). Each tab is a link (the tab lives in the URL, so it is shareable, works with
// Back and is rendered on the server) and opens page 1 of its group. WAI-ARIA tabs with manual
// activation: Left/Right/Home/End move the focus between the tabs, Enter opens the focused one.

import Link from "next/link";
import { useRef } from "react";

import { buttonVariants } from "@/components/ui/button";

import { listHref, PANEL_ID, tabId, TABS, type ReservationCounts, type ReservationGroup } from "./reservations-data";

export function ReservationTabs({ active, counts }: { active: ReservationGroup; counts?: ReservationCounts }) {
  const tabs = useRef<(HTMLAnchorElement | null)[]>([]);

  function onKeyDown(event: React.KeyboardEvent<HTMLAnchorElement>, index: number) {
    const target =
      event.key === "ArrowRight"
        ? (index + 1) % TABS.length
        : event.key === "ArrowLeft"
          ? (index - 1 + TABS.length) % TABS.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? TABS.length - 1
              : null;
    if (target === null) return;
    event.preventDefault();
    tabs.current[target]?.focus();
  }

  return (
    <div role="tablist" aria-label="Hotel reservation groups" className="flex flex-wrap gap-2">
      {TABS.map((tab, index) => {
        const selected = tab.group === active;
        return (
          <Link
            key={tab.group}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            id={tabId(tab.group)}
            href={listHref(tab.group)}
            role="tab"
            aria-selected={selected}
            aria-controls={PANEL_ID}
            tabIndex={selected ? 0 : -1}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={buttonVariants({ variant: selected ? "default" : "neutral" })}
          >
            {tab.label}
            {counts && <span className="tabular-nums">({counts[tab.group]})</span>}
          </Link>
        );
      })}
    </div>
  );
}
