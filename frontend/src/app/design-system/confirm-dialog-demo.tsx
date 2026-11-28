"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";

export function ConfirmDialogDemo() {
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [result, setResult] = useState("");
  return (
    <div className="flex max-w-lg flex-col gap-4 rounded-base border-2 border-border bg-background p-4 shadow-shadow">
      <p>This preview makes no backend requests and deletes no data.</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={simulateFailure} onChange={event => setSimulateFailure(event.target.checked)} />
        Simulate a failed action
      </label>
      <ConfirmDialog
        trigger={<Button>Preview delete confirmation</Button>}
        title="Delete this example?"
        description="Confirm to simulate deleting the example, or go back to keep it."
        confirmLabel="Delete example"
        pendingLabel="Deleting example…"
        onConfirm={async () => {
          setResult("");
          await new Promise(resolve => setTimeout(resolve, 600));
          if (simulateFailure) throw new ApiError(503, "The example could not be deleted. Please try again.");
          setResult("Example deletion confirmed. No real data was changed.");
        }}
      />
      {result && <p role="status">{result}</p>}
    </div>
  );
}
