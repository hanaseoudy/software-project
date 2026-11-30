"use client";

// ITN-01: the owner edits an itinerary's title (required, max 100 characters), its
// countries (one or more from the predefined list, GEN-12) and its start date.
// PATCH /api/itineraries/:id sends only the fields that changed. Day dates are not
// stored: the backend derives each one from the start date (start date + day number - 1),
// so a new start date shifts every day's date. The backend stays the authority (GEN-13);
// its field errors are shown next to each field (GEN-02).

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { CountryPicker, getCountries } from "@/components/reference-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

export const TITLE_MAX_LENGTH = 100;

/** The parts of GET /api/itineraries/:id this form needs. */
export interface EditableItinerary {
  id: string;
  title: string;
  countryIds: string[];
  /** YYYY-MM-DD */
  startDate: string;
  dayCount: number;
}

export interface ItineraryChanges {
  title?: string;
  countryIds?: string[];
  startDate?: string;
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

/** Only the fields that differ from the saved itinerary. */
export function changedFields(saved: EditableItinerary, title: string, countryIds: string[], startDate: string): ItineraryChanges {
  const changes: ItineraryChanges = {};
  if (title !== saved.title) changes.title = title;
  if (countryIds.join(",") !== saved.countryIds.join(",")) changes.countryIds = countryIds;
  if (startDate !== saved.startDate) changes.startDate = startDate;
  return changes;
}

/** "2026-12-20" -> "Sun, 20 Dec 2026" (a calendar date, so no time-zone shift). */
export function formatDay(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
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

export function EditItineraryForm({ itinerary }: { itinerary: EditableItinerary }) {
  const router = useRouter();
  const toast = useToast();
  const detailsHref = `/itineraries/${encodeURIComponent(itinerary.id)}`;

  const [title, setTitle] = useState(itinerary.title);
  const [countryIds, setCountryIds] = useState<string[]>(itinerary.countryIds);
  const [countryNames, setCountryNames] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState("");
  const [startDate, setStartDate] = useState(itinerary.startDate);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Names for the chosen countries (the same cached list the country picker loads).
  useEffect(() => {
    let active = true;
    getCountries().then(
      (list) => active && setCountryNames(Object.fromEntries(list.map((c) => [c.code, c.name]))),
      () => undefined, // the picker shows the load error and "Try again"; the tags keep the codes
    );
    return () => {
      active = false;
    };
  }, []);

  const changes = changedFields(itinerary, title, countryIds, startDate);
  const hasChanges = Object.keys(changes).length > 0;
  const alreadyAdded = !!selected && countryIds.includes(selected);
  const startDateChanged = startDate !== itinerary.startDate;
  const days = itinerary.dayCount;

  function addCountry() {
    if (!selected || alreadyAdded) return;
    setCountryIds((list) => [...list, selected]);
    setSelected("");
    setErrors((current) => {
      const rest = { ...current };
      delete rest.countryIds;
      return rest;
    });
  }

  function removeCountry(code: string) {
    setCountryIds((list) => list.filter((c) => c !== code));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateItinerary(title, countryIds, startDate);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0 || !hasChanges) return;

    setSaving(true);
    try {
      await apiFetch(`/itineraries/${encodeURIComponent(itinerary.id)}`, { method: "PATCH", json: changes });
      toast.success("Changes saved");
      router.push(detailsHref);
      router.refresh();
    } catch (error) {
      setSaving(false);
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(groupErrors(error.fieldErrors));
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't save your changes. Please try again.");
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
          Choose a country from the list and press Add. Keep at least one country.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <CountryPicker
            label="Country"
            name="country"
            value={selected}
            disabled={saving}
            onChange={(value) => setSelected(value)}
          />
          <Button type="button" variant="secondary" disabled={!selected || alreadyAdded || saving} onClick={addCountry}>
            Add country
          </Button>
        </div>
        {alreadyAdded && <p className="text-sm">This country is already in the list.</p>}

        {countryIds.length > 0 ? (
          <ul aria-label="Chosen countries" className="flex flex-wrap gap-2">
            {countryIds.map((code) => {
              const name = countryNames[code] ?? code;
              return (
                <li
                  key={code}
                  className="flex items-center gap-1 rounded-base border-2 border-border bg-secondary-background py-1 pr-1 pl-3 text-sm font-heading"
                >
                  {name}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => removeCountry(code)}
                    aria-label={`Remove ${name}`}
                    className="rounded-base p-1 hover:bg-main hover:text-main-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    <X aria-hidden="true" className="size-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm">No countries in the list.</p>
        )}
        {errors.countryIds?.length ? (
          <ul role="alert" className="flex flex-col gap-1 text-sm font-heading text-main">
            {errors.countryIds.map((message, index) => (
              <li key={index}>{message}</li>
            ))}
          </ul>
        ) : null}
      </fieldset>

      <FormField
        name="startDate"
        label="Start date"
        required
        errors={errors}
        className="sm:max-w-sm"
        hint={
          days > 0
            ? `Your ${days} ${days === 1 ? "day follows" : "days follow"} the start date: changing it moves the date of every day.`
            : undefined
        }
      >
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
      {startDateChanged && days > 0 && startDate && (
        <p role="status" className="rounded-base border-2 border-border bg-mustard p-3 text-sm text-foreground">
          When you save, day 1 will be on {formatDay(startDate)} and every other day moves with it.
        </p>
      )}

      {formError && (
        <p role="alert" className="text-sm font-heading text-main">
          {formError}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={saving || !hasChanges}>
            {saving ? (
              <>
                <Spinner /> Saving…
              </>
            ) : (
              "Save changes"
            )}
          </Button>
          <Link href={detailsHref} className={buttonVariants({ variant: "neutral" })}>
            Cancel
          </Link>
        </div>
        {!hasChanges && !saving && <p className="text-sm">Change something to save it.</p>}
      </div>
    </form>
  );
}
