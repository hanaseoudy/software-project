"use client";

// ACC-14: search by name or email and filter by role and status. The filters live in the URL
// (?search=&role=&status=), so the server page loads the matching accounts; applying them goes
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
  ACCOUNTS_PATH,
  accountsHref,
  hasFilters,
  ROLE_FILTERS,
  SEARCH_MAX_LENGTH,
  STATUS_FILTERS,
  type AccountFilters as Filters,
} from "./account-types";

const selectClass =
  "h-10 w-full appearance-none rounded-base border-2 bg-secondary-background py-2 pr-9 pl-3 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function validateFilters(filters: Filters): FieldErrors {
  if (filters.search.trim().length > SEARCH_MAX_LENGTH) {
    return { search: [`Search must be at most ${SEARCH_MAX_LENGTH} characters`] };
  }
  return {};
}

export function AccountFilters({ initial, errors: serverErrors = {} }: { initial: Filters; errors?: FieldErrors }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>(serverErrors);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clientErrors = validateFilters(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    router.push(accountsHref(values, 1));
  }

  return (
    <form
      noValidate
      role="search"
      aria-label="Search accounts"
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-base border-2 border-border bg-background p-4 shadow-shadow"
    >
      <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr]">
        <FormField name="search" label="Name or email" errors={errors}>
          {(props) => (
            <Input
              {...props}
              type="search"
              value={values.search}
              onChange={(event) => setValues((v) => ({ ...v, search: event.target.value }))}
            />
          )}
        </FormField>
        <FormField name="role" label="Role" errors={errors}>
          {(props) => (
            <div className="relative">
              <select
                {...props}
                value={values.role}
                onChange={(event) => setValues((v) => ({ ...v, role: event.target.value as Filters["role"] }))}
                className={cn(selectClass, props["aria-invalid"] ? "border-main" : "border-border")}
              >
                <option value="">All roles</option>
                {ROLE_FILTERS.map((filter) => (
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
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Search</Button>
        {hasFilters(initial) && (
          <Link href={ACCOUNTS_PATH} className={buttonVariants({ variant: "neutral" })}>
            Clear filters
          </Link>
        )}
      </div>
    </form>
  );
}
