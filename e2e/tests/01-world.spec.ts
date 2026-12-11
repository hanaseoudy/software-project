// Creates (or reuses) the E2E test airline, hotel, moderators, flights and rooms.
import { expect, test } from "@playwright/test";

import { world } from "../support/world";

test("setup: the E2E test data exists", async () => {
  test.setTimeout(300_000);
  const w = await world();
  expect(w.airline.id).toBeTruthy();
  expect(w.flights.main.id).toBeTruthy();
  expect(w.rooms).toHaveLength(3);
});
