import type { Metadata } from "next";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import type { CurrentUser } from "@/lib/auth/types";

import { PoliciesForm } from "./policies-form";
import type { HotelPolicies } from "./policy-rules";

// HTL-11 (HTL-09, HTL-10): /hotel/policies, hotel moderators only (the hotel layout's
// RouteGuard; the backend checks the moderator's hotel on save). PDF §9 moderator
// dashboards: Dynamic SSR + client form. The hotel id is /auth/me providerId (BE-2). The
// current policies come from GET /api/hotels/:id (HTL-02 details: checkInTime,
// checkOutTime, cancellationTiers), the only route that returns them. ApiError is never
// re-thrown (frontend/README.md, "Errors in Server Components").
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hotel policies",
};

export default async function HotelPoliciesPage() {
  let hotelId: string | null;
  let hotel: (HotelPolicies & { name: string }) | null = null;
  // Only a 404 from the hotel request means the hotel is missing or inactive.
  let loadingHotel = false;
  try {
    const me = await serverFetch<CurrentUser>("/auth/me");
    hotelId = me.providerType === "hotel" ? (me.providerId ?? null) : null;
    loadingHotel = true;
    if (hotelId) hotel = await serverFetch<HotelPolicies & { name: string }>(`/hotels/${encodeURIComponent(hotelId)}`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    const notFound = loadingHotel && isApiError(error) && error.status === 404;
    return (
      <Shell>
        <ErrorState
          title={notFound ? "Your hotel isn't available" : "We couldn't load your policies"}
          message={
            notFound
              ? "Your hotel wasn't found or isn't active, so its policies can't be loaded. Ask an admin to check it."
              : isApiError(error)
                ? error.message
                : "Something went wrong. Please try again."
          }
          backHref={notFound ? "/hotel" : "/hotel/policies"}
          backLabel={notFound ? "Back to the dashboard" : "Try again"}
        />
      </Shell>
    );
  }

  if (!hotelId || !hotel) {
    return (
      <Shell>
        <ErrorState
          title="No hotel is linked to your account"
          message="Ask an admin to link your moderator account to a hotel, then try again."
          backHref="/hotel"
        />
      </Shell>
    );
  }

  return (
    <Shell subtitle={hotel.name}>
      <PoliciesForm
        hotelId={hotelId}
        initialPolicies={{
          checkInTime: hotel.checkInTime,
          checkOutTime: hotel.checkOutTime,
          cancellationTiers: hotel.cancellationTiers,
        }}
      />
    </Shell>
  );
}

function Shell({ subtitle, children }: { subtitle?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">Hotel policies</h1>
        {subtitle && <p>{subtitle}</p>}
      </header>
      {children}
    </main>
  );
}
