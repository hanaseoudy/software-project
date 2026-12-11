"use client";

import { useState } from "react";

import { Pagination } from "@/components/pagination";

// GEN-05 preview: 45 sample rows, 10 per page (like the backend), with no network call.
const ROWS = Array.from({ length: 45 }, (_, i) => `Sample hotel ${i + 1}`);
const PAGE_SIZE = 10;

export function PaginationDemo() {
  const [page, setPage] = useState(1);
  const totalPages = Math.ceil(ROWS.length / PAGE_SIZE);
  const rows = ROWS.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="flex max-w-lg flex-col gap-4 rounded-base border-2 border-border bg-background p-4 shadow-shadow">
      <p>45 sample rows, 10 per page. This preview makes no backend requests.</p>
      <ul aria-label="Sample hotels" className="flex flex-col gap-1">
        {rows.map((row) => (
          <li key={row}>{row}</li>
        ))}
      </ul>
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} label="Sample hotel pages" />
    </div>
  );
}
