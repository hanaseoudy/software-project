import { BedDouble, Map as MapIcon, NotebookPen, Plane, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";

// GEN-1 (ACC-04, GEN-14, GEN-15): the home / landing page for guests and registered users.
// Registered users land here after login (ACC-04: homeFor() sends the User role to "/").
// Static rendering (ticket: "Static / ISR", public page for SEO): no data, no cookies and no
// per-request work, so it is built once and is the same for everyone. The navbar (FND-2)
// shows the guest or user links.

export const metadata: Metadata = {
  title: "Travel Planner",
  description:
    "Search flights and hotels, plan day-by-day itineraries with budgets, and share travel experiences on the blog.",
};

interface EntryPoint {
  title: string;
  /** What the user can do there, from the requirement that defines the page. */
  description: string;
  href: string;
  action: string;
  icon: LucideIcon;
}

const ENTRY_POINTS: EntryPoint[] = [
  {
    // FLT-11
    title: "Flights",
    description: "Search flights by departure and arrival airport, departure date and number of passengers.",
    href: "/flights",
    action: "Search flights",
    icon: Plane,
  },
  {
    // HTL-11
    title: "Hotels",
    description: "Search hotels by city or country, check-in and check-out dates, guests and rooms.",
    href: "/hotels",
    action: "Search hotels",
    icon: BedDouble,
  },
  {
    // ITN-21
    title: "Itineraries",
    description: "Search public itineraries by title, country or city, and view their days, activities and budget.",
    href: "/explore",
    action: "Explore itineraries",
    icon: MapIcon,
  },
  {
    // BLG-02
    title: "Blog",
    description: "Browse published travel posts and filter them by tag.",
    href: "/blog",
    action: "Read the blog",
    icon: NotebookPen,
  },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-12">
      <header className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-4xl sm:text-5xl">Travel Planner</h1>
        <p className="text-lg">
          Plan your trips in one place: search flights and hotels, build day-by-day itineraries with budgets, and share
          your travel experiences on the blog.
        </p>
      </header>
      <ul className="grid gap-6 sm:grid-cols-2" aria-label="Start planning">
        {ENTRY_POINTS.map(({ title, description, href, action, icon: Icon }) => (
          <li key={href} className="flex">
            <Card className="w-full">
              <CardHeader>
                <h2 className="flex items-center gap-2 font-display text-2xl">
                  <Icon aria-hidden="true" className="size-6 shrink-0" />
                  {title}
                </h2>
                <CardDescription className="text-base">{description}</CardDescription>
              </CardHeader>
              <CardFooter className="mt-auto">
                <Link href={href} className={buttonVariants()}>
                  {action}
                </Link>
              </CardFooter>
            </Card>
          </li>
        ))}
      </ul>
    </main>
  );
}
