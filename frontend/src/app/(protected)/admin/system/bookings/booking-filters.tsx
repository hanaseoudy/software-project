"use client";

// ACC-17: filter the bookings by type, status and the day they were made (from / to). The
// filters live in the URL, so the server page loads the matching bookings; applying them goes
// back to page 1. Backend field errors for the filters are shown next to each field (GEN-02).

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

import {
  BOOKINGS_PATH,
  bookingsHref,
  hasFilters,
  STATUS_FILTERS,
  TYPE_FILTERS,
  validateFilters,
  type BookingFilters as Filters,
} from "./booking-types";

const selectClass =
  "h-10 w-full appearance-none rounded-base border-2 bg-secondary-background py-2 pr-9 pl-3 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function BookingFilters({ initial, errors: serverErrors = {} }: { initial: Filters; errors?: FieldErrors }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>(serverErrors);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clientErrors = validateFilters(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    router.push(bookingsHref(values, 1));
  }

  return (
    <form
      noValidate
      aria-label="Filter bookings"
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-base border-2 border-border bg-background p-4 shadow-shadow"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField name="type" label="Type" errors={errors}>
          {(props) => (
            <div className="relative">
              <select
                {...props}
                value={values.type}
                onChange={(event) => setValues((v) => ({ ...v, type: event.target.value as Filters["type"] }))}
                className={cn(selectClass, props["aria-invalid"] ? "border-main" : "border-border")}
              >
                <option value="">Flights and hotels</option>
                {TYPE_FILTERS.map((filter) => (
                  <option key={filter.value} value={filter.value}>{filter.label}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
            </div>
          )}
        </FormField>
        <FormField name="status" label="Status" errors={errors}>
          {(props) => (
            <div className="relative">
              <select
                {...props}
                value={values.status}
                onChange={(event) => setValues((v) => ({ ...v, status: event.target.value as Filters["status"] }))}
                className={cn(selectClass, props["aria-invalid"] ? "border-main" : "border-border")}
              >
                <option value="">All statuses</option>
                {STATUS_FILTERS.map((filter) => (
                  <option key={filter.value} value={filter.value}>{filter.label}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
            </div>
          )}
        </FormField>
        <FormField name="from" label="Booked from" errors={errors}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={values.from}
              onChange={(event) => setValues((v) => ({ ...v, from: event.target.value }))}
            />
          )}
        </FormField>
        <FormField name="to" label="Booked to" errors={errors}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={values.to}
              onChange={(event) => setValues((v) => ({ ...v, to: event.target.value }))}
            />
          )}
        </FormField>
      </div>
      <p className="text-sm">The dates filter the day the booking was made (UTC); both days are included.</p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Show bookings</Button>
        {hasFilters(initial) && (
          <Link href={BOOKINGS_PATH} className={buttonVariants({ variant: "neutral" })}>
            Clear filters
          </Link>
        )}
      </div>
    </form>
  );
}
