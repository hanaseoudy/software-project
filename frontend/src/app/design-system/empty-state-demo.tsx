"use client";

import { useState } from "react";

import { EmptyState } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// GEN-04 preview: an empty list and a search with no results. No network call.
const CITIES = ["Cairo", "Alexandria", "Luxor", "Aswan", "Hurghada"];

export function EmptyStateDemo() {
  const [query, setQuery] = useState("");
  const results = CITIES.filter((city) => city.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <EmptyState headingLevel={3} title="No itineraries yet" message="Itineraries you create will appear here." />

      <div className="flex flex-col gap-4 rounded-base border-2 border-border bg-background p-4 shadow-shadow">
        <div className="flex flex-col gap-2">
          <Label htmlFor="ds-empty-search">Search sample cities</Label>
          <Input id="ds-empty-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Try “Paris”" />
        </div>
        {results.length > 0 ? (
          <ul aria-label="Sample cities" className="flex flex-col gap-1">
            {results.map((city) => (
              <li key={city}>{city}</li>
            ))}
          </ul>
        ) : (
          <EmptyState
            variant="search"
            headingLevel={3}
            className="shadow-none"
            action={
              <Button variant="secondary" onClick={() => setQuery("")}>
                Clear search
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}
