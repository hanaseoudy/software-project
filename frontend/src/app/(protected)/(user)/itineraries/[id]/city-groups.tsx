import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/dialogs";
import { EmptyState } from "@/components/feedback";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatMoney } from "@/lib/format";
import { dateLabel, type OverviewData } from "./overview-data";

export function CityGroups({ data, disabled, onMove, onDelete }: {
  data: OverviewData; disabled: boolean;
  onMove: (id: string, position: number) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  if (!data.days.length) return <EmptyState title="Every adventure starts with a day"
    message="Choose a city below to add the first day of your trip." />;
  const days = new Map(data.days.map(day => [day.id, day]));
  return <div className="flex flex-col gap-6">
    {data.groups.map(group => <Card key={group.firstDay.id}>
      <CardHeader>
        <h3 className="break-words font-display text-2xl text-main">{group.city.name}</h3>
        <p className="text-sm">{group.dayCount} {group.dayCount === 1 ? "day" : "days"} · {dateLabel(group.firstDay.date)} to {dateLabel(group.lastDay.date)}</p>
        <div className="mt-2 flex flex-wrap gap-2" aria-label={`Budget subtotals for ${group.city.name}, day ${group.firstDay.dayNumber}`}>
          {group.budgetSubtotals.length ? group.budgetSubtotals.map(subtotal =>
            <span key={subtotal.currency} className="rounded-base border-2 border-border bg-mustard px-3 py-1 text-sm">
              {formatMoney(subtotal.total, subtotal.currency)}
            </span>) : <p className="text-sm">No recorded budget costs in this group.</p>}
        </div>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col gap-4" aria-label={`Days in ${group.city.name}, starting day ${group.firstDay.dayNumber}`}>
          {group.dayIds.map(id => {
            const day = days.get(id)!;
            return <li key={id} className="flex min-w-0 flex-col gap-3 border-t-2 border-border pt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="font-display text-xl">Day {day.dayNumber} · {group.city.name}</h4>
                <time dateTime={day.date} className="text-sm">{dateLabel(day.date)}</time>
              </div>
              <p className="whitespace-pre-wrap break-words text-sm">{day.notes || "No notes yet."}</p>
              <div className="flex flex-wrap gap-3">
                <Button type="button" variant="secondary" disabled={disabled || day.dayNumber === 1}
                  aria-label={`Move day ${day.dayNumber} up`} onClick={() => onMove(id, day.dayNumber - 1)}><ArrowUp aria-hidden="true" />Move up</Button>
                <Button type="button" variant="secondary" disabled={disabled || day.dayNumber === data.days.length}
                  aria-label={`Move day ${day.dayNumber} down`} onClick={() => onMove(id, day.dayNumber + 1)}><ArrowDown aria-hidden="true" />Move down</Button>
                <ConfirmDialog trigger={<Button type="button" variant="neutral" disabled={disabled} aria-label={`Delete day ${day.dayNumber}`}><Trash2 aria-hidden="true" />Delete day</Button>}
                  title={`Delete day ${day.dayNumber}?`} description="This removes the day and its associated records. Remaining days, dates and budgets will be recalculated."
                  confirmLabel="Delete day" onConfirm={() => onDelete(id)} />
              </div>
              <Link href={`/itineraries/${encodeURIComponent(data.itinerary.id)}/days/${encodeURIComponent(id)}`} className="self-start text-sm underline"
                aria-label={`Open day ${day.dayNumber}: activities and budget`}>Open day {day.dayNumber}: activities and budget</Link>
            </li>;
          })}
        </ol>
      </CardContent>
    </Card>)}
  </div>;
}
