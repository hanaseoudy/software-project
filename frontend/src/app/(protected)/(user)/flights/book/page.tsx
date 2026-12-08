import type { Metadata } from "next";

import type { FlightDetailsData } from "@/app/(public)/flights/[id]/flight-details";
import { cabinLabel } from "@/app/(public)/flights/search-params";
import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { formatAirportDateTime, formatMoney } from "@/lib/format";

import { FlightBookingForm } from "./booking-form";
import { initialPassengers, type BookingLeg } from "./booking-rules";

// FLT-3 (FLT-19, FLT-12 b, FLT-22): /flights/book?flight=<id>&cabin=<class>[&return=<id>]
// [&adults&children&infants]. Registered users only: the (user) layout's RouteGuard and the
// backend's RolesGuard on POST /api/flight-bookings (a guest is sent to /login and comes back,
// ACC-10). PDF §9 user booking pages: Dynamic SSR, so the flights are loaded on the server
// (GET /api/flights/:id, which also gives the airline's baggage policy, FLT-08) and the client
// form handles the passengers. The search (/flights) and the flight page (/flights/[id]) link
// here. Errors follow frontend/README.md: ApiError is caught here and never re-thrown.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Book your flight",
};

type SearchParams = Record<string, string | string[] | undefined>;

/** GET /api/flights/:id, with the parts of the airline and the local times this page uses. */
type FlightForBooking = FlightDetailsData & {
  airline?: (FlightDetailsData["airline"] & { baggagePolicy?: { extraBagPrice?: number; maxExtraBagsPerPassenger?: number } }) | null;
  departureLocalTime?: string;
};

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

const SEARCH_HREF = "/flights";

type LegResult = { leg: BookingLeg } | { problem: { title: string; message: string; backHref: string; backLabel: string } } | { unauthorized: true };

async function loadLeg(id: string, cabinClass: string, label: string): Promise<LegResult> {
  let flight: FlightForBooking;
  try {
    flight = await serverFetch<FlightForBooking>(`/flights/${encodeURIComponent(id)}`);
  } catch (error) {
    if (isUnauthorized(error)) return { unauthorized: true };
    if (isApiError(error) && (error.status === 404 || error.status === 400)) {
      return {
        problem: {
          title: "Flight not found",
          message: `The ${label.toLowerCase()} flight doesn't exist. Please search again.`,
          backHref: SEARCH_HREF,
          backLabel: "Search flights",
        },
      };
    }
    return {
      problem: {
        title: "We couldn't load this flight",
        message: isApiError(error) ? error.message : "Something went wrong. Please try again.",
        backHref: SEARCH_HREF,
        backLabel: "Back to flights",
      },
    };
  }

  const details = `/flights/${encodeURIComponent(id)}`;
  // FLT-30: only Scheduled flights that have not left yet can be booked.
  if (flight.status !== "SCHEDULED" || Date.parse(flight.departureTime) <= Date.now()) {
    return {
      problem: {
        title: "This flight can't be booked",
        message: `Flight ${flight.flightNumber} is ${flight.status === "CANCELLED" ? "cancelled" : "no longer open for booking"}. Please choose another flight.`,
        backHref: SEARCH_HREF,
        backLabel: "Search flights",
      },
    };
  }
  const cabin = flight.cabins.find((c) => c.cabinClass === cabinClass);
  if (!cabin) {
    return {
      problem: {
        title: "This cabin isn't on the flight",
        message: `Flight ${flight.flightNumber} has no ${cabinLabel(cabinClass)} cabin. Choose one of its cabins.`,
        backHref: details,
        backLabel: "See the flight's cabins",
      },
    };
  }
  const policy = flight.airline?.baggagePolicy;
  return {
    leg: {
      id,
      label,
      flightNumber: flight.flightNumber,
      airlineName: flight.airline?.name ?? "",
      from: flight.departureAirport.iataCode,
      to: flight.arrivalAirport.iataCode,
      departureTime: flight.departureTime,
      arrivalTime: flight.arrivalTime,
      departureTimezone: flight.departureAirport.timezone,
      arrivalTimezone: flight.arrivalAirport.timezone,
      departureDate: (flight.departureLocalTime ?? flight.departureTime).slice(0, 10),
      fare: cabin.price,
      seatsRemaining: cabin.seatsRemaining,
      freeBags: cabin.freeBags,
      maxBagWeightKg: cabin.maxBagWeightKg,
      extraBagPrice: policy?.extraBagPrice ?? 0,
      maxExtraBagsPerPassenger: policy?.maxExtraBagsPerPassenger ?? 0,
    },
  };
}

export default async function BookFlightPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await searchParams;
  const flightId = one(query.flight);
  const returnId = one(query.return);
  const cabinClass = one(query.cabin);

  if (!flightId || !cabinClass) {
    return (
      <Shell>
        <ErrorState
          title="Choose a flight first"
          message="Search for a flight and choose a cabin, then come back here to enter the passengers."
          backHref={SEARCH_HREF}
          backLabel="Search flights"
        />
      </Shell>
    );
  }

  const results = await Promise.all([
    loadLeg(flightId, cabinClass, "Outbound"),
    ...(returnId ? [loadLeg(returnId, cabinClass, "Return")] : []),
  ]);
  if (results.some((r) => "unauthorized" in r)) return <SessionRecovery />;
  const problem = results.find((r): r is Extract<LegResult, { problem: unknown }> => "problem" in r);
  if (problem) {
    return (
      <Shell>
        <ErrorState {...problem.problem} />
      </Shell>
    );
  }
  const legs = results.map((r) => (r as Extract<LegResult, { leg: unknown }>).leg);
  const cabinName = cabinLabel(cabinClass);

  return (
    <Shell>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">
            {legs.length === 2 ? "Your round trip" : "Your flight"} · {cabinName}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-3">
            {legs.map((leg) => (
              <li key={leg.id} className="flex flex-col gap-1 rounded-base border-2 border-border bg-background p-3 text-sm">
                <span className="font-heading">
                  {leg.label}: {leg.airlineName ? `${leg.airlineName} ` : ""}
                  {leg.flightNumber} · {leg.from} to {leg.to}
                </span>
                <span>
                  Departs {formatAirportDateTime(leg.departureTime, leg.departureTimezone)} ({leg.from} time) · arrives{" "}
                  {formatAirportDateTime(leg.arrivalTime, leg.arrivalTimezone)} ({leg.to} time)
                </span>
                <span>
                  {formatMoney(leg.fare, "USD")} per seat ·{" "}
                  {leg.freeBags > 0
                    ? `${leg.freeBags} free ${leg.freeBags === 1 ? "bag" : "bags"} of up to ${leg.maxBagWeightKg} kg each`
                    : "No free bags"}{" "}
                  · {leg.seatsRemaining} {leg.seatsRemaining === 1 ? "seat" : "seats"} left
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <FlightBookingForm
        legs={legs}
        cabinClass={cabinClass}
        cabinName={cabinName}
        initialPassengers={initialPassengers(one(query.adults), one(query.children), one(query.infants))}
        backHref={SEARCH_HREF}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">Book your flight</h1>
        <p className="text-sm">Enter the passengers, then continue to the checkout.</p>
      </div>
      {children}
    </main>
  );
}
