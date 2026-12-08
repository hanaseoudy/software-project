"use client";

// GEN-07: filter the audit log by action, target type and the day the action happened (from /
// to). The filters live in the URL, so the server page loads the matching entries; applying them
// goes back to page 1. Backend field errors for the filters are shown next to each field (GEN-02).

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
  ACTION_FILTERS,
  AUDIT_LOGS_PATH,
  auditLogsHref,
  hasFilters,
  TARGET_FILTERS,
  validateFilters,
  type AuditFilters as Filters,
} from "./audit-types";

const selectClass =
  "h-10 w-full appearance-none rounded-base border-2 bg-secondary-background py-2 pr-9 pl-3 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function AuditFilters({ initial, errors: serverErrors = {} }: { initial: Filters; errors?: FieldErrors }) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>(serverErrors);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clientErrors = validateFilters(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    router.push(auditLogsHref(values, 1));
  }

  return (
    <form
      noValidate
      aria-label="Filter the audit log"
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-base border-2 border-border bg-background p-4 shadow-shadow"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField name="action" label="Action" errors={errors}>
          {(props) => (
            <div className="relative">
              <select
                {...props}
                value={values.action}
                onChange={(event) => setValues((v) => ({ ...v, action: event.target.value as Filters["action"] }))}
                className={cn(selectClass, props["aria-invalid"] ? "border-main" : "border-border")}
              >
                <option value="">All actions</option>
                {ACTION_FILTERS.map((filter) => (
                  <option key={filter.value} value={filter.value}>{filter.label}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
            </div>
          )}
        </FormField>
        <FormField name="targetType" label="Target" errors={errors}>
          {(props) => (
            <div className="relative">
              <select
                {...props}
                value={values.targetType}
                onChange={(event) => setValues((v) => ({ ...v, targetType: event.target.value as Filters["targetType"] }))}
                className={cn(selectClass, props["aria-invalid"] ? "border-main" : "border-border")}
              >
                <option value="">All targets</option>
                {TARGET_FILTERS.map((filter) => (
                  <option key={filter.value} value={filter.value}>{filter.label}</option>
                ))}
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
      <p className="text-sm">The dates filter the day the action happened (UTC); both days are included.</p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Show entries</Button>
        {hasFilters(initial) && (
          <Link href={AUDIT_LOGS_PATH} className={buttonVariants({ variant: "neutral" })}>
            Clear filters
          </Link>
        )}
      </div>
    </form>
  );
}
