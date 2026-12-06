import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import type { CurrentUser } from "@/lib/auth/types";

// GEN-2 (ACC-04, GEN-14): /admin/system, the admin's home after login. Admins only (the
// admin/system layout's RouteGuard). PDF §9 admin dashboards: Dynamic SSR. The only data is the
// admin's name from /auth/me; if that fails for any reason but 401, the links still show.
// ApiError is never re-thrown (frontend/README.md, "Errors in Server Components").
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin home",
};

interface AdminLink {
  href: string;
  title: string;
  description: string;
}

const ADMIN_SECTIONS: { heading: string; links: AdminLink[] }[] = [
  {
    heading: "Accounts",
    links: [
      { href: "/admin/system/accounts", title: "Accounts", description: "Find user and moderator accounts and manage them." },
      { href: "/admin/system/moderators/new", title: "Create a moderator", description: "Add an airline or hotel moderator account." },
    ],
  },
  {
    heading: "Providers",
    links: [
      { href: "/admin/system/providers", title: "Providers", description: "See all airlines and hotels." },
      { href: "/admin/system/airlines/new", title: "Create an airline", description: "Add a new airline." },
      { href: "/admin/system/hotels/new", title: "Create a hotel", description: "Add a new hotel." },
    ],
  },
  {
    heading: "Activity",
    links: [
      { href: "/admin/system/bookings", title: "Bookings", description: "See flight and hotel bookings across the platform." },
      { href: "/admin/system/reports", title: "Reports", description: "Review content that users have reported." },
      { href: "/admin/system/audit-logs", title: "Audit log", description: "See who changed what, and when." },
      { href: "/admin/system/analytics", title: "Analytics", description: "Bookings and revenue over time." },
    ],
  },
];

export default async function AdminHomePage() {
  let firstName: string | null = null;
  try {
    const me = await serverFetch<CurrentUser>("/auth/me");
    firstName = me.firstName;
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-heading sm:text-4xl">Admin home</h1>
        <p className="[overflow-wrap:anywhere]">
          {firstName ? `Welcome, ${firstName}. ` : "Welcome. "}Choose what you want to manage.
        </p>
      </div>

      {ADMIN_SECTIONS.map(section => (
        <section key={section.heading} aria-labelledby={`admin-${section.heading}`} className="flex flex-col gap-4">
          <h2 id={`admin-${section.heading}`} className="font-display text-2xl font-heading">
            {section.heading}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {section.links.map(link => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="block h-full rounded-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <Card className="h-full transition-transform hover:translate-x-boxShadowX hover:translate-y-boxShadowY hover:shadow-none">
                    <CardHeader>
                      <CardTitle className="font-display text-xl">{link.title}</CardTitle>
                      <CardDescription>{link.description}</CardDescription>
                    </CardHeader>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
