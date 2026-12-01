"use client";

// HTL-13 (HTL-04, HTL-05, HTL-06): everything a hotel moderator changes on one room.
//   - details: beds, maximum guests, price      PATCH  /hotels/:id/rooms/:roomId
//   - bookable dates: add / edit / remove        POST | PATCH /hotels/:id/rooms/:roomId/availability,
//                                                DELETE /hotels/:id/rooms/:roomId/availability/:rangeId
//   - blocked dates                              POST   /hotels/:id/rooms/:roomId/blocks
//   - deactivate                                 PATCH  /hotels/:id/rooms/:roomId/deactivate
//   - delete (only if never reserved)            DELETE /hotels/:id/rooms/:roomId
// Remove, deactivate and delete ask first (GEN-03). The backend refuses changes that
// touch Confirmed or Pending Payment reservations (409); its message is shown as is.

import { Ban, CalendarPlus, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { ConfirmDialog } from "@/components/dialogs";
import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { formatMoney } from "@/lib/format";

import {
  BLOCK_REASON_MAX_LENGTH,
  detailsFromRoom,
  detailsPatch,
  sortRanges,
  validateBlock,
  validateBookableRange,
  validateDetails,
  type DateRange,
  type HotelRoom,
  type RoomDetailsValues,
} from "./room-rules";

interface Props {
  hotelId: string;
  initialRoom: HotelRoom;
}

/** Shows a failed request: field errors next to the fields, anything else (403/404/409) as a message. */
function failure(error: unknown, fallback: string): { errors: FieldErrors; message: string | null } {
  if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) return { errors: error.fieldErrors, message: null };
  return { errors: {}, message: isApiError(error) ? error.message : fallback };
}

function FormMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm font-heading text-main">
      {message}
    </p>
  );
}

export function EditRoom({ hotelId, initialRoom }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [room, setRoom] = useState<HotelRoom>(initialRoom);
  const base = `/hotels/${encodeURIComponent(hotelId)}/rooms/${encodeURIComponent(room.id)}`;

  async function deactivate() {
    const updated = await apiFetch<Partial<HotelRoom>>(`${base}/deactivate`, { method: "PATCH" });
    setRoom((current) => ({ ...current, ...updated, isActive: false }));
    toast.success(`Room ${room.roomNumber} is deactivated`);
  }

  async function remove() {
    await apiFetch(base, { method: "DELETE" });
    toast.success(`Room ${room.roomNumber} was deleted`);
    router.push("/hotel");
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="flex flex-wrap items-center gap-2">
        <span>{room.type}</span>
        {room.isActive ? <Badge>Active</Badge> : <Badge variant="neutral">Deactivated</Badge>}
      </p>
      {!room.isActive && (
        <p className="text-sm">This room is deactivated: guests can&apos;t find or book it.</p>
      )}

      <DetailsCard base={base} room={room} onSaved={(updated) => setRoom((current) => ({ ...current, ...updated }))} />

      <BookableDatesCard
        base={base}
        ranges={room.availabilityRanges}
        onChange={(availabilityRanges) => setRoom((current) => ({ ...current, availabilityRanges }))}
      />

      <BlocksCard base={base} blocks={room.blocks} onChange={(blocks) => setRoom((current) => ({ ...current, blocks }))} />

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Deactivate or delete</CardTitle>
          <CardDescription>
            Deactivate a room to stop new bookings. A room can be deleted only if it was never reserved.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          {room.isActive && (
            <ConfirmDialog
              trigger={
                <Button variant="secondary">
                  <Ban aria-hidden="true" />
                  Deactivate room
                </Button>
              }
              title={`Deactivate room ${room.roomNumber}?`}
              description="Guests will no longer find or book it. This is refused while it has an upcoming Confirmed or Pending Payment reservation."
              confirmLabel="Deactivate room"
              pendingLabel="Deactivating…"
              onConfirm={deactivate}
            />
          )}
          <ConfirmDialog
            trigger={
              <Button variant="secondary">
                <Trash2 aria-hidden="true" />
                Delete room
              </Button>
            }
            title={`Delete room ${room.roomNumber}?`}
            description="This can't be undone. Only rooms that were never reserved can be deleted."
            confirmLabel="Delete room"
            pendingLabel="Deleting…"
            onConfirm={remove}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function DetailsCard({ base, room, onSaved }: { base: string; room: HotelRoom; onSaved: (room: Partial<HotelRoom>) => void }) {
  const toast = useToast();
  const [values, setValues] = useState<RoomDetailsValues>(() => detailsFromRoom(room));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const clientErrors = validateDetails(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    const patch = detailsPatch(room, values);
    if (Object.keys(patch).length === 0) {
      setMessage("Nothing to save: no field was changed.");
      return;
    }
    setSaving(true);
    try {
      const updated = await apiFetch<Partial<HotelRoom>>(base, { method: "PATCH", json: patch });
      onSaved(updated);
      toast.success("Room details saved");
    } catch (error) {
      const result = failure(error, "We couldn't save the room. Please try again.");
      setErrors(result.errors);
      setMessage(result.message);
    } finally {
      setSaving(false);
    }
  }

  const field = (key: keyof RoomDetailsValues) => ({
    value: values[key],
    disabled: saving,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [key]: event.target.value })),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Room details</CardTitle>
        <CardDescription>
          A new price applies to new bookings only; existing bookings keep their price. Now{" "}
          {formatMoney(room.pricePerNight, room.currency)} per night.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
          <div className="grid gap-6 sm:grid-cols-3">
            <FormField name="beds" label="Beds" required errors={errors}>
              {(props) => <Input {...props} {...field("beds")} type="number" inputMode="numeric" min={1} step={1} />}
            </FormField>
            <FormField name="maxOccupancy" label="Maximum guests" required errors={errors}>
              {(props) => <Input {...props} {...field("maxOccupancy")} type="number" inputMode="numeric" min={1} step={1} />}
            </FormField>
            <FormField name="pricePerNight" label="Price per night (USD)" required errors={errors}>
              {(props) => <Input {...props} {...field("pricePerNight")} type="number" inputMode="decimal" min={0.01} step={0.01} />}
            </FormField>
          </div>
          <FormMessage message={message} />
          <div>
            <Button type="submit" disabled={saving}>
              {saving && <Spinner />}
              Save details
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** Two date fields and a submit button, used to add, edit and block ranges. */
function DatesForm({
  idPrefix,
  initial,
  submitLabel,
  icon,
  withReason = false,
  validate,
  send,
  onCancel,
}: {
  idPrefix: string;
  initial?: DateRange;
  submitLabel: string;
  icon?: React.ReactNode;
  withReason?: boolean;
  validate: (startDate: string, endDate: string, reason: string) => FieldErrors;
  send: (startDate: string, endDate: string, reason: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [startDate, setStartDate] = useState(initial?.startDate ?? "");
  const [endDate, setEndDate] = useState(initial?.endDate ?? "");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const clientErrors = validate(startDate, endDate, reason);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    setSaving(true);
    try {
      await send(startDate, endDate, reason.trim());
      if (!initial) {
        setStartDate("");
        setEndDate("");
        setReason("");
      }
    } catch (error) {
      const result = failure(error, "We couldn't save these dates. Please try again.");
      setErrors(result.errors);
      setMessage(result.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4" aria-busy={saving || undefined}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id={`${idPrefix}-start`} name="startDate" label="First day" required errors={errors}>
          {(props) => <Input {...props} type="date" value={startDate} disabled={saving} onChange={(e) => setStartDate(e.target.value)} />}
        </FormField>
        <FormField id={`${idPrefix}-end`} name="endDate" label="Last day" required errors={errors}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={endDate}
              min={startDate || undefined}
              disabled={saving}
              onChange={(e) => setEndDate(e.target.value)}
            />
          )}
        </FormField>
        {withReason && (
          <FormField
            id={`${idPrefix}-reason`}
            name="reason"
            label="Reason"
            errors={errors}
            hint={`Optional, for example Renovation. At most ${BLOCK_REASON_MAX_LENGTH} characters.`}
            className="sm:col-span-2"
          >
            {(props) => (
              <Input
                {...props}
                value={reason}
                maxLength={BLOCK_REASON_MAX_LENGTH}
                disabled={saving}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </FormField>
        )}
      </div>
      <FormMessage message={message} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant={initial ? "default" : "secondary"} disabled={saving}>
          {saving ? <Spinner /> : icon}
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function BookableDatesCard({
  base,
  ranges,
  onChange,
}: {
  base: string;
  ranges: DateRange[];
  onChange: (ranges: DateRange[]) => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null);
  const sorted = sortRanges(ranges);

  async function add(startDate: string, endDate: string) {
    const range = await apiFetch<DateRange>(`${base}/availability`, { method: "POST", json: { startDate, endDate } });
    onChange([...ranges, range]);
    toast.success("Bookable dates added");
  }

  async function update(rangeId: string, startDate: string, endDate: string) {
    const range = await apiFetch<DateRange>(`${base}/availability`, {
      method: "PATCH",
      json: { rangeId, startDate, endDate },
    });
    onChange(ranges.map((r) => (r.id === rangeId ? { ...r, ...range } : r)));
    setEditing(null);
    toast.success("Bookable dates updated");
  }

  async function removeRange(rangeId: string) {
    await apiFetch(`${base}/availability/${encodeURIComponent(rangeId)}`, { method: "DELETE" });
    onChange(ranges.filter((r) => r.id !== rangeId));
    toast.success("Bookable dates removed");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Bookable dates</CardTitle>
        <CardDescription>
          Guests can book the room only inside these ranges. Both days are included, ranges must not overlap, and days
          with a Confirmed or Pending Payment reservation can&apos;t be taken out.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {sorted.length === 0 ? (
          <p className="text-sm">No bookable dates yet. Until you add some, guests can&apos;t book this room.</p>
        ) : (
          <ul className="flex flex-col gap-3" aria-label="Bookable date ranges">
            {sorted.map((range) => (
              <li key={range.id} className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-3">
                {editing === range.id ? (
                  <DatesForm
                    idPrefix={`range-${range.id}`}
                    initial={range}
                    submitLabel="Save dates"
                    validate={(s, e) => validateBookableRange(s, e, ranges, range.id)}
                    send={(s, e) => update(range.id, s, e)}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <span className="font-heading">
                      {range.startDate} to {range.endDate}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        aria-label={`Edit ${range.startDate} to ${range.endDate}`}
                        onClick={() => setEditing(range.id)}
                      >
                        <Pencil aria-hidden="true" />
                        Edit
                      </Button>
                      <ConfirmDialog
                        trigger={
                          <Button size="sm" variant="secondary" aria-label={`Remove ${range.startDate} to ${range.endDate}`}>
                            <Trash2 aria-hidden="true" />
                            Remove
                          </Button>
                        }
                        title="Remove these bookable dates?"
                        description={`Guests will no longer be able to book ${range.startDate} to ${range.endDate}. This is refused if a Confirmed or Pending Payment reservation falls in it.`}
                        confirmLabel="Remove dates"
                        pendingLabel="Removing…"
                        onConfirm={() => removeRange(range.id)}
                      />
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <section aria-labelledby="add-range-heading" className="flex flex-col gap-3">
          <h2 id="add-range-heading" className="font-display text-lg">
            Add bookable dates
          </h2>
          <DatesForm
            idPrefix="add-range"
            submitLabel="Add dates"
            icon={<CalendarPlus aria-hidden="true" />}
            validate={(s, e) => validateBookableRange(s, e, ranges)}
            send={(s, e) => add(s, e)}
          />
        </section>
      </CardContent>
    </Card>
  );
}

function BlocksCard({ base, blocks, onChange }: { base: string; blocks: DateRange[]; onChange: (blocks: DateRange[]) => void }) {
  const toast = useToast();
  const sorted = sortRanges(blocks);

  async function block(startDate: string, endDate: string, reason: string) {
    const created = await apiFetch<DateRange>(`${base}/blocks`, {
      method: "POST",
      json: { startDate, endDate, ...(reason ? { reason } : {}) },
    });
    onChange([...blocks, created]);
    toast.success("Dates blocked");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Blocked dates</CardTitle>
        <CardDescription>
          Block days when the room can&apos;t be used, for example for maintenance. Days with a Confirmed or Pending Payment
          reservation can&apos;t be blocked.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {sorted.length === 0 ? (
          <p className="text-sm">No blocked dates.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Blocked date ranges">
            {sorted.map((b) => (
              <li
                key={b.id}
                className="flex flex-col gap-1 rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm"
              >
                <span className="font-heading">
                  {b.startDate} to {b.endDate}
                </span>
                <span>{b.reason ? `Reason: ${b.reason}` : "No reason given"}</span>
              </li>
            ))}
          </ul>
        )}
        <section aria-labelledby="block-heading" className="flex flex-col gap-3">
          <h2 id="block-heading" className="font-display text-lg">
            Block dates
          </h2>
          <DatesForm
            idPrefix="block"
            submitLabel="Block dates"
            icon={<Ban aria-hidden="true" />}
            withReason
            validate={validateBlock}
            send={block}
          />
        </section>
      </CardContent>
    </Card>
  );
}
