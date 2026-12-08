"use client";

// GEN-10: resolve one open report, always after a confirmation (GEN-03).
//   PATCH /api/admin/reports/:id  { action: "dismiss" | "hide" | "delete" }
//   200 { status, otherReportsResolved } · 404 report or content not found · 409 already resolved
// Hide and delete also resolve the other open reports about the same item. After every outcome that
// changes the queue (success, 409) the server page is refreshed, so handled reports leave the list.

import { Check, EyeOff, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/dialogs";
import { useToast } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch, isApiError } from "@/lib/api";

import { TYPE_LABEL, type ReportAction, type ReportItem, type ResolveReportResult } from "./report-types";

function othersText(count: number) {
  if (count === 0) return "";
  return count === 1 ? " 1 other report about it was resolved too." : ` ${count} other reports about it were resolved too.`;
}

export function ReportActions({ report }: { report: ReportItem }) {
  const router = useRouter();
  const toast = useToast();
  const kind = TYPE_LABEL[report.contentType].toLowerCase();
  const contentExists = report.contentPreview !== null;

  function action(type: ReportAction) {
    return async () => {
      try {
        const result = await apiFetch<ResolveReportResult>(`/admin/reports/${encodeURIComponent(report.id)}`, {
          method: "PATCH",
          json: { action: type },
        });
        if (type === "dismiss") toast.success(`Report dismissed. The ${kind} stays as it is.`);
        if (type === "hide") toast.success(`The ${kind} is hidden.${othersText(result.otherReportsResolved)}`);
        if (type === "delete") toast.success(`The ${kind} was deleted.${othersText(result.otherReportsResolved)}`);
      } catch (error) {
        if (isApiError(error) && error.status === 409) {
          toast.info("This report was already handled, maybe by another admin. The list is up to date now.");
        } else if (isApiError(error) && error.status === 404 && type !== "dismiss") {
          throw new ApiError(404, `This ${kind} no longer exists. Dismiss the report instead.`);
        } else {
          throw error;
        }
      }
      router.refresh();
    };
  }

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Resolve this report">
      <ConfirmDialog
        trigger={
          <Button size="sm" variant="secondary">
            <Check aria-hidden="true" />
            Dismiss
          </Button>
        }
        title="Dismiss this report?"
        description={`The ${kind} stays as it is and the report leaves the list.`}
        confirmLabel="Dismiss report"
        pendingLabel="Dismissing…"
        onConfirm={action("dismiss")}
      />
      {contentExists && (
        <>
          <ConfirmDialog
            trigger={
              <Button size="sm" variant="secondary">
                <EyeOff aria-hidden="true" />
                Hide {kind}
              </Button>
            }
            title={`Hide this ${kind}?`}
            description={`Only its author and admins will see it. Other open reports about it are resolved too.`}
            confirmLabel={`Hide ${kind}`}
            pendingLabel="Hiding…"
            onConfirm={action("hide")}
          />
          <ConfirmDialog
            trigger={
              <Button size="sm" variant="secondary">
                <Trash2 aria-hidden="true" />
                Delete {kind}
              </Button>
            }
            title={`Delete this ${kind}?`}
            description={`This can't be undone. Other open reports about it are resolved too.`}
            confirmLabel={`Delete ${kind}`}
            pendingLabel="Deleting…"
            onConfirm={action("delete")}
          />
        </>
      )}
    </div>
  );
}
