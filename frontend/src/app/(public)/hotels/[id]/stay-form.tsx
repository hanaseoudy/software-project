"use client";

// HTL-2 (HTL-15): the stay dates of the hotel page. It checks them first, then puts them in
// the URL (/hotels/[id]?checkIn=…&checkOut=…); the page reads the URL and asks the backend
// for the free rooms on the server. Errors the backend returns for these dates arrive as
// `initialErrors` and show per field (GEN-02).

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";

import { todayLocal } from "../search-params";
import { detailsHref, validateStay, type Stay } from "./hotel-types";

interface Props {
  hotelId: string;
  initialStay: Stay;
  initialErrors?: FieldErrors;
}

export function StayForm({ hotelId, initialStay, initialErrors = {} }: Props) {
  const router = useRouter();
  const [stay, setStay] = useState<Stay>(initialStay);
  const [errors, setErrors] = useState<FieldErrors>(initialErrors);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clientErrors = validateStay(stay);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    // New dates start the room list again from page 1 and clear the chosen rooms.
    startTransition(() => router.push(detailsHref(hotelId, { stay })));
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label="Choose your stay dates"
      aria-busy={pending || undefined}
      className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
    >
      <FormField name="checkIn" label="Check-in" required errors={errors}>
        {(props) => (
          <Input
            {...props}
            type="date"
            min={todayLocal()}
            value={stay.checkIn}
            disabled={pending}
            onChange={(event) => setStay((s) => ({ ...s, checkIn: event.target.value }))}
          />
        )}
      </FormField>
      <FormField name="checkOut" label="Check-out" required errors={errors}>
        {(props) => (
          <Input
            {...props}
            type="date"
            min={stay.checkIn || todayLocal()}
            value={stay.checkOut}
            disabled={pending}
            onChange={(event) => setStay((s) => ({ ...s, checkOut: event.target.value }))}
          />
        )}
      </FormField>
      <Button type="submit" disabled={pending} className="sm:mt-7">
        {pending ? "Checking…" : "Show free rooms"}
      </Button>
    </form>
  );
}
