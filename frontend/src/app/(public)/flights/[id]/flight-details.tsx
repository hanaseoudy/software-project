import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAirportDateTime, formatMoney } from "@/lib/format";

// FLT-2 (FLT-17, GEN-06): what GET /api/flights/:id returns, shown for guests and users.

export interface FlightAirport {
  iataCode: string;
  name?: string;
  city?: string;
  timezone: string;
}

export interface FlightCabin {
  cabinId: string;
  cabinClass: string;
  totalSeats: number;
  seatsRemaining: number;
  price: number;
  currency?: string;
  freeBags: number;
  maxBagWeightKg: number;
}

export interface CancellationRule {
  daysBeforeDeparture: number;
  refundPercent: number;
}

export interface FlightDetailsData {
  _id?: string;
  id?: string;
  flightNumber: string;
  status: "SCHEDULED" | "CANCELLED" | "DEPARTED";
  airline?: { name?: string; code?: string } | null;
  departureAirport: FlightAirport;
  arrivalAirport: FlightAirport;
  departureTime: string;
  arrivalTime: string;
  cabins: FlightCabin[];
  cancellationPolicy?: { rules?: CancellationRule[] };
}

const CABIN_LABELS: Record<string, string> = {
  ECONOMY: "Economy",
  PREMIUM_ECONOMY: "Premium Economy",
  BUSINESS: "Business",
  FIRST: "First",
};

/** "2 h 30 min", from the two UTC instants (never from the local clock times). */
export function formatDuration(departure: string, arrival: string): string {
  const minutes = Math.round((new Date(arrival).getTime() - new Date(departure).getTime()) / 60000);
  if (!Number.isFinite(minutes) || minutes < 0) return "—";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "2 free bags of up to 23 kg each" or "No free bags". */
export function formatBaggage(freeBags: number, maxBagWeightKg: number): string {
  if (freeBags <= 0) return "No free bags";
  return `${freeBags} free ${freeBags === 1 ? "bag" : "bags"} of up to ${maxBagWeightKg} kg each`;
}

/** The refund wording of one tier, highest threshold first (FLT-09). */
export function describeRules(rules: CancellationRule[]): string[] {
  return [...rules]
    .sort((a, b) => b.daysBeforeDeparture - a.daysBeforeDeparture)
    .map(
      (rule) =>
        `${rule.daysBeforeDeparture} or more days before departure: ${rule.refundPercent}% refund`,
    );
}

export function bookHref(flightId: string, cabinClass: string): string {
  return `/flights/book?${new URLSearchParams({ flight: flightId, cabin: cabinClass })}`;
}

export function FlightDetails({ flight, flightId }: { flight: FlightDetailsData; flightId: string }) {
  const dep = flight.departureAirport;
  const arr = flight.arrivalAirport;
  const rules = flight.cancellationPolicy?.rules ?? [];
  const bookable = flight.status === "SCHEDULED";

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">
          {flight.airline?.name ? `${flight.airline.name} ` : ""}Flight {flight.flightNumber}
        </h1>
        <p className="flex flex-wrap items-center gap-2">
          {dep.iataCode} to {arr.iataCode}
          <Badge>{flight.status.charAt(0) + flight.status.slice(1).toLowerCase()}</Badge>
        </p>
      </div>

      {!bookable && (
        <Card role="status">
          <CardHeader>
            <CardTitle className="font-display text-xl">This flight cannot be booked</CardTitle>
            <CardDescription>Only Scheduled flights can be booked. This flight is {flight.status.toLowerCase()}.</CardDescription>
          </CardHeader>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Schedule</CardTitle>
          <CardDescription>Each time is in its airport&apos;s local time.</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="font-heading">Departure</dt>
              <dd>
                {dep.name ? `${dep.name} (${dep.iataCode})` : dep.iataCode}
                {dep.city ? `, ${dep.city}` : ""}
              </dd>
              <dd>{formatAirportDateTime(flight.departureTime, dep.timezone, { showZone: true })}</dd>
            </div>
            <div>
              <dt className="font-heading">Arrival</dt>
              <dd>
                {arr.name ? `${arr.name} (${arr.iataCode})` : arr.iataCode}
                {arr.city ? `, ${arr.city}` : ""}
              </dd>
              <dd>{formatAirportDateTime(flight.arrivalTime, arr.timezone, { showZone: true })}</dd>
            </div>
            <div>
              <dt className="font-heading">Duration</dt>
              <dd>{formatDuration(flight.departureTime, flight.arrivalTime)}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Cabins</CardTitle>
        </CardHeader>
        <CardContent>
          {flight.cabins.length === 0 ? (
            <p>This flight has no cabins to book yet.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {flight.cabins.map((cabin) => {
                const label = CABIN_LABELS[cabin.cabinClass] ?? cabin.cabinClass;
                const soldOut = cabin.seatsRemaining <= 0;
                return (
                  <li
                    key={cabin.cabinId}
                    className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex flex-col gap-1">
                      <h2 className="font-display text-lg font-heading">{label}</h2>
                      <p className="font-heading">{formatMoney(cabin.price, cabin.currency ?? "USD")} per passenger</p>
                      <p className="text-sm">
                        {soldOut ? "No seats left" : `${cabin.seatsRemaining} ${cabin.seatsRemaining === 1 ? "seat" : "seats"} left`}
                      </p>
                      <p className="text-sm">{formatBaggage(cabin.freeBags, cabin.maxBagWeightKg)}</p>
                    </div>
                    {bookable && !soldOut ? (
                      <Link
                        href={bookHref(flightId, cabin.cabinClass)}
                        className={buttonVariants()}
                        aria-label={`Book ${label}`}
                      >
                        Book
                      </Link>
                    ) : (
                      <span className="text-sm font-heading">{soldOut ? "Sold out" : "Not available"}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Cancellation policy</CardTitle>
          <CardDescription>
            A cancellation uses the tier with the highest number of days that does not exceed the days left. If no
            tier applies, the refund is 0%.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rules.length === 0 ? (
            <p>This airline has no cancellation tiers, so a cancellation gets a 0% refund.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {describeRules(rules).map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div>
        <Link href="/flights" className={buttonVariants({ variant: "neutral" })}>
          Back to flights
        </Link>
      </div>
    </>
  );
}
