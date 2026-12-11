// FLT-9 (ACC-04, FLT-30): the airline moderator's flights on /airline. Server-rendered; no hooks.
// One row per flight from GET /api/flights (the moderator's own airline, earliest departure
// first, 10 per page): number, route, departure in the airport's time (GEN-06), seats sold,
// status (Scheduled / Cancelled / Departed) and links to edit the flight and see its bookings.

import { PlaneTakeoff } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Paginated } from "@/lib/api";
import { formatAirportDateTime } from "@/lib/format";

export const NEW_FLIGHT_HREF = "/airline/flights/new";

export type FlightStatus = "SCHEDULED" | "CANCELLED" | "DEPARTED";

interface ListAirport {
  iataCode: string;
  city?: string;
  timezone: string;
}

/** One item of GET /api/flights (backend FlightsService.listMyFlights, the fields this page uses). */
export interface ModeratorFlight {
  _id: string;
  flightNumber: string;
  status: FlightStatus;
  airline?: { name?: string; code?: string };
  departureAirport: ListAirport;
  arrivalAirport: ListAirport;
  departureTime: string;
  arrivalTime: string;
  cabins: { cabinClass: string; totalSeats: number; bookedSeats: number; heldSeats: number }[];
}

// GEN-17 colours with readable text, like the booking status badge.
const STATUS: Record<FlightStatus, { label: string; className: string }> = {
  SCHEDULED: { label: "Scheduled", className: "bg-secondary-background text-foreground" },
  CANCELLED: { label: "Cancelled", className: "bg-terracotta text-foreground" },
  DEPARTED: { label: "Departed", className: "bg-background text-foreground" },
};

export function FlightStatusBadge({ status }: { status: string }) {
  const known = STATUS[status as FlightStatus];
  return <Badge className={known?.className}>{known?.label ?? status}</Badge>;
}

function seatsSold(flight: ModeratorFlight): string {
  const total = flight.cabins.reduce((sum, cabin) => sum + cabin.totalSeats, 0);
  const booked = flight.cabins.reduce((sum, cabin) => sum + cabin.bookedSeats, 0);
  return `${booked} of ${total} seats booked`;
}

function route(flight: ModeratorFlight): string {
  return `${flight.departureAirport.iataCode} → ${flight.arrivalAirport.iataCode}`;
}

export function MyFlights({ data, pageHref }: { data: Paginated<ModeratorFlight>; pageHref: (page: number) => string }) {
  if (data.total === 0) {
    return (
      <EmptyState
        title="No flights yet"
        message="Add your airline's first flight so travellers can find and book it."
        icon={PlaneTakeoff}
        action={
          <Link href={NEW_FLIGHT_HREF} className={buttonVariants()}>
            Add flight
          </Link>
        }
      />
    );
  }

  if (data.items.length === 0) {
    return (
      <EmptyState
        title="This page is empty"
        message="There are no flights on this page."
        action={
          <Link href={pageHref(1)} className={buttonVariants({ variant: "secondary" })}>
            First page
          </Link>
        }
      />
    );
  }

  return (
    <section aria-labelledby="flights-heading" className="flex flex-col gap-3">
      <h2 id="flights-heading" className="text-2xl">
        Flights <span className="text-base font-base">({data.total})</span>
      </h2>
      <ul className="flex flex-col gap-3">
        {data.items.map((flight) => {
          const id = encodeURIComponent(flight._id);
          const editable = flight.status === "SCHEDULED";
          return (
            <li
              key={flight._id}
              aria-label={`${flight.flightNumber} ${route(flight)}`}
              className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-4 shadow-shadow sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading">{flight.flightNumber}</h3>
                  <span>{route(flight)}</span>
                  <FlightStatusBadge status={flight.status} />
                </div>
                <p className="text-sm [overflow-wrap:anywhere]">
                  Departs{" "}
                  {formatAirportDateTime(flight.departureTime, flight.departureAirport.timezone, { showZone: true })}
                </p>
                <p className="text-sm">{seatsSold(flight)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/airline/flights/${id}`}
                  className={buttonVariants({ variant: editable ? "default" : "secondary" })}
                  aria-label={`${editable ? "Edit" : "View"} flight ${flight.flightNumber}`}
                >
                  {editable ? "Edit" : "View"}
                </Link>
                <Link
                  href={`/airline/flights/${id}/bookings`}
                  className={buttonVariants({ variant: "secondary" })}
                  aria-label={`Bookings of flight ${flight.flightNumber}`}
                >
                  Bookings
                </Link>
              </div>
            </li>
          );
        })}
      </ul>
      <Pagination page={data.page} totalPages={data.totalPages} getPageHref={pageHref} />
    </section>
  );
}
