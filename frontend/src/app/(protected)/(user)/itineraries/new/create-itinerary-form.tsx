"use client";

// ITN-01: create an itinerary with a required title (max 100 characters), one or more
// countries from the predefined list (GEN-12, GET /api/countries) and a start date.
// POST /api/itineraries; the backend makes it private by default and stays the
// authority for every rule (GEN-13). Its field errors are shown next to each field (GEN-02).

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { CountryPicker, type Country } from "@/components/reference-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

export const TITLE_MAX_LENGTH = 100;

interface CreatedItinerary {
  _id?: string;
  id?: string;
}

/** The checks the backend also makes, so the user sees them before sending (UX only). */
export function validateItinerary(title: string, countryIds: string[], startDate: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!title.trim()) errors.title = ["Enter a title."];
  else if (title.length > TITLE_MAX_LENGTH) errors.title = [`The title can have at most ${TITLE_MAX_LENGTH} characters.`];
  if (countryIds.length === 0) errors.countryIds = ["Add at least one country."];
  if (!startDate) errors.startDate = ["Choose a start date."];
  return errors;
}

/** Backend keys such as "countryIds.0" are shown under the countries field. */
function groupErrors(errors: FieldErrors): FieldErrors {
  const grouped: FieldErrors = {};
  for (const [key, messages] of Object.entries(errors)) {
    const field = key.startsWith("countryIds") ? "countryIds" : key;
    grouped[field] = [...(grouped[field] ?? []), ...messages];
  }
  return grouped;
}

export function CreateItineraryForm() {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [countries, setCountries] = useState<Country[]>([]);
  const [selected, setSelected] = useState("");
  const [selectedCountry, setSelectedCountry] = useState<Country | undefined>();
  const [startDate, setStartDate] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const alreadyAdded = countries.some((c) => c.code === selected);

  function addCountry() {
    if (!selectedCountry || alreadyAdded) return;
    setCountries((list) => [...list, selectedCountry]);
    setSelected("");
    setSelectedCountry(undefined);
    setErrors((current) => {
      const rest = { ...current };
      delete rest.countryIds;
      return rest;
    });
  }

  function removeCountry(code: string) {
    setCountries((list) => list.filter((c) => c.code !== code));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const countryIds = countries.map((c) => c.code);
    const clientErrors = validateItinerary(title, countryIds, startDate);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const created = await apiFetch<CreatedItinerary>("/itineraries", {
        method: "POST",
        json: { title, countryIds, startDate },
      });
      toast.success("Itinerary created");
      const id = created?._id ?? created?.id;
      router.push(id ? `/itineraries/${encodeURIComponent(id)}` : "/itineraries");
    } catch (error) {
      setSaving(false);
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(groupErrors(error.fieldErrors));
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't create the itinerary. Please try again.");
      }
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
      <FormField
        name="title"
        label="Title"
        required
        errors={errors}
        hint={`${title.length}/${TITLE_MAX_LENGTH} characters`}
      >
        {(props) => (
          <Input
            {...props}
            type="text"
            value={title}
            maxLength={TITLE_MAX_LENGTH}
            autoComplete="off"
            placeholder="e.g. Summer trip to Europe"
            disabled={saving}
            onChange={(event) => setTitle(event.target.value)}
          />
        )}
      </FormField>

      <fieldset className="flex flex-col gap-3" aria-describedby="countries-hint">
        <legend className="mb-2 text-sm font-heading">
          Countries<span className="font-base"> (required)</span>
        </legend>
        <p id="countries-hint" className="text-sm">
          Choose a country from the list and press Add. You can add more than one.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <CountryPicker
            label="Country"
            name="country"
            value={selected}
            disabled={saving}
            onChange={(value, country) => {
              setSelected(value);
              setSelectedCountry(country);
            }}
          />
          <Button
            type="button"
            variant="secondary"
            className="sm:mb-0"
            disabled={!selectedCountry || alreadyAdded || saving}
            onClick={addCountry}
          >
            Add country
          </Button>
        </div>
        {alreadyAdded && <p className="text-sm">This country is already in the list.</p>}

        {countries.length > 0 ? (
          <ul aria-label="Chosen countries" className="flex flex-wrap gap-2">
            {countries.map((country) => (
              <li
                key={country.code}
                className="flex items-center gap-1 rounded-base border-2 border-border bg-secondary-background py-1 pr-1 pl-3 text-sm font-heading"
              >
                {country.name}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => removeCountry(country.code)}
                  aria-label={`Remove ${country.name}`}
                  className="rounded-base p-1 hover:bg-main hover:text-main-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  <X aria-hidden="true" className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm">No countries added yet.</p>
        )}
        {errors.countryIds?.length ? (
          <ul role="alert" className="flex flex-col gap-1 text-sm font-heading text-main">
            {errors.countryIds.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        ) : null}
      </fieldset>

      <FormField name="startDate" label="Start date" required errors={errors} className="sm:max-w-xs">
        {(props) => (
          <Input
            {...props}
            type="date"
            value={startDate}
            disabled={saving}
            onChange={(event) => setStartDate(event.target.value)}
          />
        )}
      </FormField>

      <p className="text-sm">New itineraries are private: only you can see them until you make them public.</p>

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
            "Create itinerary"
          )}
        </Button>
        <Link href="/itineraries" className={buttonVariants({ variant: "neutral" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
