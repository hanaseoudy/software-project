"use client";

// HTL-10 (HTL-01, GEN-08): the hotel moderator edits their hotel's profile.
//   GET   /api/hotels/:hotelId          the profile (ids and display names of country and city)
//   PATCH /api/hotels/:hotelId          name, address, country, city, description, star class,
//                                       amenities, and the list of photos (to remove one)
//   POST  /api/hotels/:hotelId/images   upload photos, one file per request (JPG or PNG, 5 MB, up to 5)
// The hotel is the moderator's own (providerId); the backend checks that too (GEN-13). Backend
// field errors are shown next to each field (GEN-02).

import { X } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from "react";

import { useCurrentUser } from "@/components/auth";
import { ConfirmDialog } from "@/components/dialogs";
import { ErrorState, LoadingState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { CityPicker, CountryPicker } from "@/components/reference-data";
import { ImageUpload } from "@/components/shared/image-upload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { IMAGE_LIMITS } from "@/lib/image-validation";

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

interface HotelData {
  id: string;
  name: string;
  description?: string;
  address: string;
  city: string;
  country: string;
  starRating: number;
  amenities: string[];
  images: string[];
}

/** The same checks as the backend's UpdateHotelDto (UX only, GEN-13). */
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

export function toValues(hotel: HotelData): HotelValues {
  return {
    name: hotel.name,
    address: hotel.address,
    country: hotel.country,
    city: hotel.city,
    description: hotel.description ?? "",
    starRating: String(hotel.starRating),
    amenities: hotel.amenities ?? [],
  };
}

/** The PATCH body. The photos are not sent here: they change on their own (upload, remove). */
export function toPatchBody(values: HotelValues) {
  return {
    name: values.name.trim(),
    address: values.address.trim(),
    country: values.country,
    city: values.city,
    description: values.description.trim(),
    starRating: Number(values.starRating),
    amenities: values.amenities,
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

export function HotelProfile() {
  const { user, status } = useCurrentUser();
  if (status === "loading") return <LoadingState label="Loading your hotel" />;
  const hotelId = user?.providerType === "hotel" ? user.providerId : null;
  if (!hotelId) {
    return (
      <ErrorState
        title="No hotel is linked to your account"
        backHref="/hotel"
        message="Ask an admin to link your moderator account to a hotel, then try again."
      />
    );
  }
  return <Loader hotelId={hotelId} />;
}

function Loader({ hotelId }: { hotelId: string }) {
  const [hotel, setHotel] = useState<HotelData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch<HotelData>(`/hotels/${encodeURIComponent(hotelId)}`)
      .then((result) => !cancelled && setHotel(result))
      .catch((cause) => !cancelled && setError(cause ?? new Error("failed")));
    return () => {
      cancelled = true;
    };
  }, [hotelId, attempt]);

  if (error) {
    return (
      <ErrorState
        error={error}
        backHref="/hotel"
        onRetry={() => {
          setError(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (!hotel) return <LoadingState label="Loading your hotel" />;
  return <Editor hotel={hotel} hotelId={hotelId} />;
}

function Editor({ hotel, hotelId }: { hotel: HotelData; hotelId: string }) {
  const toast = useToast();
  const [values, setValues] = useState<HotelValues>(() => toValues(hotel));
  const [images, setImages] = useState<string[]>(hotel.images ?? []);
  const [amenity, setAmenity] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const base = `/hotels/${encodeURIComponent(hotelId)}`;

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
      const saved = await apiFetch<HotelData>(base, { method: "PATCH", json: toPatchBody(values) });
      setValues(toValues({ ...hotel, ...saved }));
      toast.success("Hotel profile saved");
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        const grouped = groupErrors(error.fieldErrors);
        setErrors(grouped);
        const shown = ["name", "address", "country", "city", "description", "starRating", "amenities"];
        const other = Object.entries(grouped).filter(([key]) => !shown.includes(key)).flatMap(([, m]) => m);
        if (other.length > 0) setFormError(other.join(" "));
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't save the profile. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  // The new photos come from the server; the form the moderator is editing is not touched (GEN-14).
  const refreshImages = useCallback(async () => {
    try {
      const fresh = await apiFetch<HotelData>(base);
      setImages(fresh.images ?? []);
    } catch {
      toast.error("The photos were uploaded, but we couldn't refresh the list. Reload the page.");
    }
  }, [base, toast]);

  async function uploadImage(file: File) {
    const body = new FormData();
    body.append("images", file);
    await apiFetch(`${base}/images`, { method: "POST", body });
  }

  async function removeImage(url: string) {
    const remaining = images.filter((image) => image !== url);
    await apiFetch(base, { method: "PATCH", json: { images: remaining } });
    setImages(remaining);
    toast.success("Photo removed");
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Photos</CardTitle>
          <CardDescription>Up to {IMAGE_LIMITS.hotel} photos, JPG or PNG, 5 MB each.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {images.length > 0 ? (
            <ul aria-label="Hotel photos" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {images.map((url, index) => (
                <li key={url} className="flex flex-col gap-2">
                  {/* Uploaded photos come from /api/uploads (proxied); next/image would need remote config. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`Photo ${index + 1} of ${hotel.name}`}
                    className="aspect-video w-full rounded-base border-2 border-border object-cover"
                  />
                  <ConfirmDialog
                    trigger={
                      <Button type="button" variant="neutral" size="sm" aria-label={`Remove photo ${index + 1}`}>
                        Remove
                      </Button>
                    }
                    title="Remove this photo?"
                    description="The photo is taken off the hotel page. You can upload it again later."
                    confirmLabel="Remove photo"
                    onConfirm={() => removeImage(url)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">No photos yet.</p>
          )}
          <ImageUpload
            maxFiles={IMAGE_LIMITS.hotel}
            currentCount={images.length}
            upload={uploadImage}
            onDone={refreshImages}
          />
        </CardContent>
      </Card>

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
                    onClick={() =>
                      set(
                        "amenities",
                        values.amenities.filter((a) => a !== item),
                      )
                    }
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

        {formError && (
          <p role="alert" className="text-sm font-heading text-main">
            {formError}
          </p>
        )}

        <div>
          <Button type="submit" disabled={saving}>
            {saving && <Spinner />}
            Save profile
          </Button>
        </div>
      </form>
    </>
  );
}
