import { BedDouble } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { isApiError, isUnauthorized, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { BookingForm } from "./booking-form";
import { initialSelection, nightsBetween, validateStay, type AvailableRoom } from "./booking-rules";

// HTL-3 (HTL-16, HTL-18): /hotels/[id]/book?checkIn=YYYY-MM-DD&checkOut=YYYY-MM-DD&rooms=id1,id2
// Registered users only: the (user) layout's RouteGuard and the backend's RolesGuard on
// POST /api/hotel-bookings. PDF §9 user booking pages: Dynamic SSR, so the free rooms for
// the dates in the URL are loaded on the server (GET /api/hotels/:id with checkIn and
// checkOut returns them in availableRooms) and the client form handles the guests.
// The hotel page (/hotels/[id]) links here with the dates and the rooms already chosen;
// without them the user picks the dates and rooms here. Errors follow frontend/README.md:
// ApiError is caught here and never re-thrown.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Book your rooms",
};

type SearchParams = Record<string, string | string[] | undefined>;

interface HotelDetails {
  id: string;
  name: string;
  cityName?: string;
  countryName?: string;
  availableRooms?: AvailableRoom[];
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function hotelPath(id: string, checkIn?: string, checkOut?: string) {
  const query = checkIn && checkOut ? `?${new URLSearchParams({ checkIn, checkOut })}` : "";
  return `/hotels/${encodeURIComponent(id)}${query}`;
}

export default async function BookHotelPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const checkIn = one(query.checkIn);
  const checkOut = one(query.checkOut);
  const roomsParam = one(query.rooms);
  const stayErrors = checkIn || checkOut ? validateStay(checkIn, checkOut) : null;
  const hasStay = !!checkIn && !!checkOut && stayErrors !== null && Object.keys(stayErrors).length === 0;

  let hotel: HotelDetails;
  try {
    hotel = await serverFetch<HotelDetails>(hasStay ? hotelPath(id, checkIn, checkOut) : hotelPath(id));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && error.status === 404) {
      return (
        <Shell>
          <ErrorState
            title="Hotel not found"
            message="This hotel doesn't exist or is not taking bookings."
            backHref="/hotels"
            backLabel="Search hotels"
          />
        </Shell>
      );
    }
    if (isApiError(error) && error.status === 400) {
      // The backend refused the dates in the URL: let the user choose others.
      const fieldErrors: FieldErrors = Object.keys(error.fieldErrors).length
        ? error.fieldErrors
        : { checkIn: [error.message] };
      return (
        <Shell>
          <DatesCard id={id} checkIn={checkIn} checkOut={checkOut} rooms={roomsParam} errors={fieldErrors} />
        </Shell>
      );
    }
    return (
      <Shell>
        <ErrorState
          title="We couldn't load this hotel"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={hotelPath(id, checkIn, checkOut)}
          backLabel="Back to the hotel"
        />
      </Shell>
    );
  }

  const where = [hotel.cityName, hotel.countryName].filter(Boolean).join(", ");

  if (!hasStay) {
    return (
      <Shell name={hotel.name} where={where}>
        <DatesCard id={id} checkIn={checkIn} checkOut={checkOut} rooms={roomsParam} errors={stayErrors ?? {}} />
      </Shell>
    );
  }

  const rooms = hotel.availableRooms ?? [];
  const nights = nightsBetween(checkIn, checkOut);
  const backHref = hotelPath(id, checkIn, checkOut);
  // "Change dates" keeps the rooms already chosen in the URL.
  const changeDatesHref = `/hotels/${encodeURIComponent(id)}/book${roomsParam ? `?${new URLSearchParams({ rooms: roomsParam })}` : ""}`;

  return (
    <Shell name={hotel.name} where={where}>
      <p className="text-sm">
        <span className="font-heading">{checkIn}</span> to <span className="font-heading">{checkOut}</span> ·{" "}
        {nights} {nights === 1 ? "night" : "nights"} ·{" "}
        <Link className="underline" href={changeDatesHref}>
          Change dates
        </Link>
      </p>
      {rooms.length === 0 ? (
        <EmptyState
          variant="search"
          icon={BedDouble}
          title="No rooms are free for these dates"
          message="Try other dates, or look at another hotel."
          action={
            <Link href={changeDatesHref} className={buttonVariants({ variant: "secondary" })}>
              Choose other dates
            </Link>
          }
        />
      ) : (
        <BookingForm
          key={`${checkIn}-${checkOut}-${roomsParam ?? ""}`}
          hotelId={id}
          checkIn={checkIn!}
          checkOut={checkOut!}
          nights={nights}
          rooms={rooms}
          initial={initialSelection(roomsParam, rooms)}
          backHref={backHref}
        />
      )}
    </Shell>
  );
}

function Shell({ name, where, children }: { name?: string; where?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">{name ? `Book ${name}` : "Book your rooms"}</h1>
        {where && <p>{where}</p>}
      </div>
      {children}
    </main>
  );
}

/** A plain GET form: it reloads this page with the dates in the URL (keeping ?rooms=). */
function DatesCard({
  id,
  checkIn,
  checkOut,
  rooms,
  errors,
}: {
  id: string;
  checkIn?: string;
  checkOut?: string;
  rooms?: string;
  errors: FieldErrors;
}) {
  const field = (name: "checkIn" | "checkOut", label: string, value?: string) => {
    const message = errors[name]?.[0];
    return (
      <div className="flex flex-col gap-2">
        <label htmlFor={name} className="text-sm font-heading">
          {label} <span className="font-base">(required)</span>
        </label>
        <Input
          id={name}
          name={name}
          type="date"
          defaultValue={value}
          required
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${name}-error` : undefined}
        />
        {message && (
          <p id={`${name}-error`} role="alert" className="text-sm font-heading text-main">
            {message}
          </p>
        )}
      </div>
    );
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">When are you staying?</CardTitle>
        <CardDescription>Choose your dates to see the rooms that are free for the whole stay.</CardDescription>
      </CardHeader>
      <CardContent>
        <form method="get" action={`/hotels/${encodeURIComponent(id)}/book`} className="flex flex-col gap-6">
          <div className="grid gap-6 sm:grid-cols-2">
            {field("checkIn", "Check-in", checkIn)}
            {field("checkOut", "Check-out", checkOut)}
          </div>
          {rooms && <input type="hidden" name="rooms" value={rooms} />}
          <div className="flex flex-wrap gap-3">
            <Button type="submit">Show free rooms</Button>
            <Link href={hotelPath(id)} className={buttonVariants({ variant: "secondary" })}>
              Back to the hotel
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
