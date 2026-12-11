"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { errorMessage, Spinner } from "@/components/feedback";

export interface ConfirmDialogProps {
  /** A button, usually the shared Button. It opens the dialog, never performs the action. */
  trigger: ReactElement;
  title?: string;
  description: string;
  /** Name the destructive action, e.g. Delete itinerary or Cancel booking. */
  confirmLabel: string;
  dismissLabel?: string;
  pendingLabel?: string;
  /** Resolve on success; throw/reject on failure so the dialog stays open for retry. */
  onConfirm: () => void | Promise<void>;
}

/** GEN-03: the action is called only by the explicit confirmation button. */
export function ConfirmDialog({
  trigger, title = "Are you sure?", description, confirmLabel,
  dismissLabel = "Go back", pendingLabel = "Working…", onConfirm,
}: ConfirmDialogProps) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const dismissRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function confirm() {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      if (mounted.current) setOpen(false);
    } catch (cause) {
      if (mounted.current) setError(errorMessage(cause));
    } finally {
      inFlight.current = false;
      if (mounted.current) setPending(false);
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={(nextOpen, details) => {
      // A request already sent cannot be cancelled by closing its confirmation UI.
      if (inFlight.current) { details.cancel(); return; }
      setError(null);
      setOpen(nextOpen);
    }}>
      <AlertDialog.Trigger render={trigger} type="button" />
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-foreground/40" />
        <AlertDialog.Popup initialFocus={dismissRef} aria-busy={pending || undefined} className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-base border-2 border-border bg-background p-5 text-foreground shadow-shadow [overflow-wrap:anywhere] sm:p-6">
          <AlertDialog.Title className="font-display text-2xl text-main">{title}</AlertDialog.Title>
          <AlertDialog.Description>{description}</AlertDialog.Description>
          {error && <p role="alert" className="text-sm font-heading text-main">{error}</p>}
          {pending && <p role="status" className="flex items-center gap-2 text-sm"><Spinner />{pendingLabel}</p>}
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
            <AlertDialog.Close render={<Button variant="secondary" className="h-auto min-h-10 whitespace-normal py-2" />} ref={dismissRef} type="button" disabled={pending}>{dismissLabel}</AlertDialog.Close>
            <Button type="button" onClick={() => void confirm()} disabled={pending} className="h-auto min-h-10 whitespace-normal py-2">{confirmLabel}</Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
