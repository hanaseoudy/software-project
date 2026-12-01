"use client";

// FLT-14 (FLT-29, ACC-11): the airline moderator sees the bookings and the passengers of one of
// their flights, the seats left per cabin, and downloads the passenger list as CSV.
//   GET /api/flights/:id/bookings           { flightId, flightNumber, cabinsRemaining[], bookings[] }
//   GET /api/flights/:id/passengers/export  text/csv (sent by apiFetch as text, saved as a file here)
// The backend lists CONFIRMED and CANCELLED bookings of the moderator's own airline and answers
// 403 for another airline's flight, 404 for an unknown one (GEN-13).

import { Download } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { ErrorState, LoadingState, EmptyState, Spinner, useToast } from "@/components/feedback";
import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api";

export interface BookingPassenger {
  firstName: string;
  lastName: string;
  seatNumber: string | null;
}

export interface FlightBooking {
  bookingReference: string | null;
  cabinClass: string;
  status: string;
  passengers: BookingPassenger[];
}

export interface FlightBookingsData {
  flightId: string;
  flightNumber: string;
  cabinsRemaining: { cabinClass: string; seatsRemaining: number }[];
  bookings: FlightBooking[];
}

const CABIN_LABELS: Record<string, string> = {
  ECONOMY: "Economy",
  PREMIUM_ECONOMY: "Premium Economy",
  BUSINESS: "Business",
  FIRST: "First",
};

export const cabinLabel = (cabinClass: string) => CABIN_LABELS[cabinClass] ?? cabinClass;

/** The name of the file the CSV is saved as (the backend uses the same name). */
export function csvFileName(flightId: string): string {
  return `flight-${flightId}-passengers.csv`;
}

/** Saves text as a file in the browser. */
function saveTextFile(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function FlightBookings({ flightId }: { flightId: string }) {
  const toast = useToast();
  const [data, setData] = useState<FlightBookingsData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);

  const reload = useCallback(() => {
    setError(null);
    setData(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<FlightBookingsData>(`/flights/${encodeURIComponent(flightId)}/bookings`)
      .then((result) => !cancelled && setData(result))
      .catch((cause) => !cancelled && setError(cause ?? new Error("failed")));
    return () => {
      cancelled = true;
    };
  }, [flightId, attempt]);

  async function exportCsv() {
    if (exporting) return;
    setExporting(true);
    try {
      const csv = await apiFetch<string>(`/flights/${encodeURIComponent(flightId)}/passengers/export`);
      saveTextFile(typeof csv === "string" ? csv : "", csvFileName(flightId));
    } catch (cause) {
      toast.error(cause);
    } finally {
      setExporting(false);
    }
  }

  if (error) return <ErrorState error={error} onRetry={reload} backHref="/airline" />;
  if (!data) return <LoadingState label="Loading the bookings" />;

  const passengerCount = data.bookings.reduce((total, booking) => total + booking.passengers.length, 0);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">Bookings of flight {data.flightNumber}</h1>
        <p className="text-sm">Confirmed and cancelled bookings. Cancelled bookings are shown but do not hold seats.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Seats remaining</CardTitle>
        </CardHeader>
        <CardContent>
          {data.cabinsRemaining.length === 0 ? (
            <p>This flight has no cabins yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-3">
              {data.cabinsRemaining.map((cabin) => (
                <li
                  key={cabin.cabinClass}
                  className="rounded-base border-2 border-border bg-secondary-background px-4 py-2 font-heading"
                >
                  {cabinLabel(cabin.cabinClass)}: {cabin.seatsRemaining} {cabin.seatsRemaining === 1 ? "seat" : "seats"} left
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-1">
            <CardTitle className="font-display text-xl">Passengers and bookings</CardTitle>
            <CardDescription>
              {data.bookings.length} {data.bookings.length === 1 ? "booking" : "bookings"}, {passengerCount}{" "}
              {passengerCount === 1 ? "passenger" : "passengers"}
            </CardDescription>
          </div>
          <Button type="button" variant="secondary" onClick={exportCsv} disabled={exporting}>
            {exporting ? <Spinner /> : <Download aria-hidden="true" className="size-4" />}
            Export CSV
          </Button>
        </CardHeader>
        <CardContent>
          {data.bookings.length === 0 ? (
            <EmptyState title="No bookings yet" message="When passengers book this flight, they appear here." headingLevel={3} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
                <caption className="sr-only">Bookings of flight {data.flightNumber}</caption>
                <thead>
                  <tr className="border-b-2 border-border">
                    <th scope="col" className="py-2 pr-4 font-heading">Reference</th>
                    <th scope="col" className="py-2 pr-4 font-heading">Passengers</th>
                    <th scope="col" className="py-2 pr-4 font-heading">Cabin</th>
                    <th scope="col" className="py-2 pr-4 font-heading">Seats</th>
                    <th scope="col" className="py-2 font-heading">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.bookings.map((booking, index) => (
                    <tr key={booking.bookingReference ?? `booking-${index}`} className="border-b border-border align-top">
                      <td className="py-3 pr-4 font-heading [overflow-wrap:anywhere]">{booking.bookingReference ?? "—"}</td>
                      <td className="py-3 pr-4">
                        <ul className="flex flex-col gap-1">
                          {booking.passengers.map((passenger, i) => (
                            <li key={i}>
                              {passenger.firstName} {passenger.lastName}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="py-3 pr-4">{cabinLabel(booking.cabinClass)}</td>
                      <td className="py-3 pr-4">
                        <ul className="flex flex-col gap-1">
                          {booking.passengers.map((passenger, i) => (
                            <li key={i}>{passenger.seatNumber ?? "Not assigned"}</li>
                          ))}
                        </ul>
                      </td>
                      <td className="py-3">
                        <BookingStatusBadge status={booking.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Link href={`/airline/flights/${encodeURIComponent(flightId)}`} className={buttonVariants({ variant: "secondary" })}>
          Edit this flight
        </Link>
        <Link href="/airline" className={buttonVariants({ variant: "neutral" })}>
          Back to dashboard
        </Link>
      </div>
    </>
  );
}
