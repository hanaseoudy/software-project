"use client";

// BON-01: the period and provider-type filters of the provider analytics page.
// They live in the URL (?type=&from=&to=), so the server page loads the matching data;
// applying a filter goes back to page 1. The backend validates them (GEN-13) and its
// field errors are shown next to each field (GEN-02).

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

import { ANALYTICS_PATH, filtersHref, validateFilters, type AnalyticsFilterValues, type ProviderType } from "./analytics-query";

export function AnalyticsFilters({
  initial,
  errors: serverErrors = {},
}: {
  initial: AnalyticsFilterValues;
  /** Field errors from the backend for the filters in the URL. */
  errors?: FieldErrors;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>(serverErrors);
  const hasFilters = !!(initial.type || initial.from || initial.to);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clientErrors = validateFilters(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    router.push(filtersHref(values));
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label="Analytics filters"
      className="flex flex-col gap-4 rounded-base border-2 border-border bg-background p-4 shadow-shadow"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField name="type" label="Provider type" errors={errors}>
          {(props) => (
            <div className="relative">
              <select
                {...props}
                value={values.type}
                onChange={(event) => setValues((v) => ({ ...v, type: event.target.value as ProviderType }))}
                className={cn(
                  "h-10 w-full appearance-none rounded-base border-2 bg-secondary-background py-2 pr-9 pl-3 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  props["aria-invalid"] ? "border-main" : "border-border",
                )}
              >
                <option value="">Airlines and hotels</option>
                <option value="flight">Airlines only</option>
                <option value="hotel">Hotels only</option>
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
            </div>
          )}
        </FormField>
        <FormField name="from" label="From" errors={errors}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={values.from}
              onChange={(event) => setValues((v) => ({ ...v, from: event.target.value }))}
            />
          )}
        </FormField>
        <FormField name="to" label="To" errors={errors}>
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
      <p className="text-sm">
        Leave the dates empty for all time. Bookings are counted by the day they were made (UTC).
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Show results</Button>
        {hasFilters && (
          <Link href={ANALYTICS_PATH} className={buttonVariants({ variant: "neutral" })}>
            Clear filters
          </Link>
        )}
      </div>
    </form>
  );
}
