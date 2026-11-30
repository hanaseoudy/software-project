"use client";

// HTL-15 (HTL-01, GEN-12): the admin creates a hotel profile with POST /api/hotels.
// Name (2–150 characters), address, country and city from the reference data (GEN-12,
// database ids, as the hotel API expects), description (up to 3000 characters), star
// class (1–5) and amenities. The backend stays the authority for every rule (GEN-13);
// its field errors are shown next to each field (GEN-02).

import { X } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type KeyboardEvent } from "react";

import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { CityPicker, CountryPicker } from "@/components/reference-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

export const NAME_MIN_LENGTH = 2;
export const NAME_MAX_LENGTH = 150;
export const DESCRIPTION_MAX_LENGTH = 3000;
export const STAR_OPTIONS = [1, 2, 3, 4, 5] as const;

export interface HotelValues {
  name: string;
  address: string;
  country: string;
  city: string;
  description: string;
  starRating: string;
  amenities: string[];
}

interface CreatedHotel {
  id: string;
  name: string;
}

const EMPTY: HotelValues = {
  name: "",
  address: "",
  country: "",
  city: "",
  description: "",
  starRating: "",
  amenities: [],
};

/** The checks the backend also makes, so the admin sees them before sending (UX only). */
export function validateHotel(values: HotelValues): FieldErrors {
  const errors: FieldErrors = {};
  const name = values.name.trim();
  if (!name) errors.name = ["Enter the hotel name."];
  else if (name.length < NAME_MIN_LENGTH) errors.name = [`The name must have at least ${NAME_MIN_LENGTH} characters.`];
  else if (name.length > NAME_MAX_LENGTH) errors.name = [`The name can have at most ${NAME_MAX_LENGTH} characters.`];
  if (!values.address.trim()) errors.address = ["Enter the address."];
  if (!values.country) errors.country = ["Choose a country."];
  if (!values.city) errors.city = ["Choose a city."];
  if (values.description.trim().length > DESCRIPTION_MAX_LENGTH) {
    errors.description = [`The description can have at most ${DESCRIPTION_MAX_LENGTH} characters.`];
  }
  if (!values.starRating) errors.starRating = ["Choose the star class."];
  return errors;
}

/** The POST /api/hotels body. Empty optional fields are left out. */
export function toCreateHotelBody(values: HotelValues) {
  const description = values.description.trim();
  return {
    name: values.name.trim(),
    address: values.address.trim(),
    country: values.country,
    city: values.city,
    starRating: Number(values.starRating),
    ...(description ? { description } : {}),
    ...(values.amenities.length ? { amenities: values.amenities } : {}),
  };
}

/** Backend keys such as "amenities.0" are shown under the amenities field. */
function groupErrors(errors: FieldErrors): FieldErrors {
  const grouped: FieldErrors = {};
  for (const [key, messages] of Object.entries(errors)) {
    const field = key.split(".")[0];
    grouped[field] = [...(grouped[field] ?? []), ...messages];
  }
  return grouped;
}

const textareaClass =
  "flex min-h-28 w-full rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm font-base text-foreground placeholder:text-foreground/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";
const selectClass =
  "flex h-10 w-full rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

export function CreateHotelForm() {
  const toast = useToast();
  const [values, setValues] = useState<HotelValues>(EMPTY);
  const [amenity, setAmenity] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<CreatedHotel | null>(null);

  function set<K extends keyof HotelValues>(key: K, value: HotelValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  const amenityTaken = values.amenities.some((a) => a.toLowerCase() === amenity.trim().toLowerCase());

  function addAmenity() {
    const value = amenity.trim();
    if (!value || amenityTaken) return;
    set("amenities", [...values.amenities, value]);
    setAmenity("");
  }

  function onAmenityKey(event: KeyboardEvent<HTMLInputElement>) {
    // Enter adds the amenity instead of sending the whole form.
    if (event.key === "Enter") {
      event.preventDefault();
      addAmenity();
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateHotel(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const hotel = await apiFetch<CreatedHotel>("/hotels", { method: "POST", json: toCreateHotelBody(values) });
      toast.success("Hotel created");
      setCreated(hotel);
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(groupErrors(error.fieldErrors));
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't create the hotel. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  function startAgain() {
    setValues(EMPTY);
    setAmenity("");
    setErrors({});
    setCreated(null);
  }

  if (created) {
    return (
      <Card className="bg-secondary-background" role="status">
        <CardHeader>
          <CardTitle className="font-display text-xl">{created.name} was created</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p>
            Next, create a hotel moderator account for it. The moderator adds the rooms, photos and policies.
          </p>
          <p className="text-sm [overflow-wrap:anywhere]">Hotel id: {created.id}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/admin/system/moderators/new" className={buttonVariants()}>
              Create a hotel moderator
            </Link>
            <Button type="button" variant="secondary" onClick={startAgain}>
              Create another hotel
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
      <FormField
        name="name"
        label="Hotel name"
        required
        errors={errors}
        hint={`${values.name.length}/${NAME_MAX_LENGTH} characters`}
      >
        {(props) => (
          <Input
            {...props}
            value={values.name}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            placeholder="e.g. Nile Palace Hotel"
            disabled={saving}
            onChange={(event) => set("name", event.target.value)}
          />
        )}
      </FormField>

      <FormField name="address" label="Address" required errors={errors}>
        {(props) => (
          <Input
            {...props}
            value={values.address}
            autoComplete="off"
            placeholder="e.g. 1 Corniche El Nil Street"
            disabled={saving}
            onChange={(event) => set("address", event.target.value)}
          />
        )}
      </FormField>

      <div className="grid gap-6 sm:grid-cols-2">
        <CountryPicker
          label="Country"
          name="country"
          valueKey="id"
          required
          value={values.country}
          error={errors.country}
          disabled={saving}
          onChange={(value) => setValues((current) => ({ ...current, country: value, city: "" }))}
        />
        {values.country ? (
          <CityPicker
            label="City"
            name="city"
            valueKey="id"
            required
            country={values.country}
            value={values.city}
            error={errors.city}
            disabled={saving}
            onChange={(value) => set("city", value)}
          />
        ) : (
          <FormField name="city" label="City" required errors={errors} hint="Choose a country first.">
            {(props) => (
              <select {...props} disabled className={selectClass} value="">
                <option value="">Select a city</option>
              </select>
            )}
          </FormField>
        )}
      </div>

      <FormField name="starRating" label="Star class" required errors={errors} className="sm:max-w-xs">
        {(props) => (
          <select
            {...props}
            className={selectClass}
            value={values.starRating}
            disabled={saving}
            onChange={(event) => set("starRating", event.target.value)}
          >
            <option value="">Select the stars</option>
            {STAR_OPTIONS.map((stars) => (
              <option key={stars} value={stars}>
                {stars} {stars === 1 ? "star" : "stars"}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <FormField
        name="description"
        label="Description"
        errors={errors}
        hint={`${values.description.length}/${DESCRIPTION_MAX_LENGTH} characters`}
      >
        {(props) => (
          <textarea
            {...props}
            className={textareaClass}
            value={values.description}
            maxLength={DESCRIPTION_MAX_LENGTH}
            placeholder="What guests should know about the hotel"
            disabled={saving}
            onChange={(event) => set("description", event.target.value)}
          />
        )}
      </FormField>

      <div className="flex flex-col gap-3">
        <FormField
          name="amenities"
          label="Amenities"
          errors={errors}
          hint="Type an amenity, such as Wi-Fi or Pool, and press Add."
        >
          {(props) => (
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                {...props}
                value={amenity}
                autoComplete="off"
                placeholder="e.g. Pool"
                disabled={saving}
                onKeyDown={onAmenityKey}
                onChange={(event) => setAmenity(event.target.value)}
              />
              <Button
                type="button"
                variant="secondary"
                disabled={!amenity.trim() || amenityTaken || saving}
                onClick={addAmenity}
              >
                Add amenity
              </Button>
            </div>
          )}
        </FormField>
        {amenityTaken && <p className="text-sm">This amenity is already in the list.</p>}
        {values.amenities.length > 0 ? (
          <ul aria-label="Amenities added" className="flex flex-wrap gap-2">
            {values.amenities.map((item) => (
              <li
                key={item}
                className="flex items-center gap-1 rounded-base border-2 border-border bg-secondary-background py-1 pr-1 pl-3 text-sm font-heading"
              >
                {item}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => set("amenities", values.amenities.filter((a) => a !== item))}
                  aria-label={`Remove ${item}`}
                  className="rounded-base p-1 hover:bg-main hover:text-main-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">No amenities added yet.</p>
        )}
      </div>

      <p className="text-sm">
        Photos are added by the hotel&apos;s moderator from the hotel profile page, after the hotel is created.
      </p>

      {formError && (
        <p role="alert" className="text-sm font-heading text-main">
          {formError}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? (
            <>
              <Spinner /> Creating…
            </>
          ) : (
            "Create hotel"
          )}
        </Button>
        <Link href="/admin/system" className={cn(buttonVariants({ variant: "neutral" }))}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
