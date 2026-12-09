// Booking through the real pages: flight passengers -> seats -> summary and policies -> Stripe payment.
import { expect, type Page } from "@playwright/test";

import type { TestFlight } from "./world";

export interface PassengerInput {
  type?: "Adult (12 or older)" | "Child (2 to 11)" | "Infant (under 2, no seat)";
  dob: string;
  first: string;
  last: string;
  document?: string;
  extraBags?: "0" | "1" | "2";
}

export const ADULT: PassengerInput = { dob: "1990-05-01", first: "Eetoo", last: "Tester", document: "A1234567" };

/** Fills the passenger form for a flight and continues: the seats are held (FLT-22). */
export async function holdFlight(page: Page, flight: TestFlight, passengers: PassengerInput[] = [ADULT], cabin = "ECONOMY", extraQuery = "") {
  const adults = passengers.filter((p) => !p.type || p.type.startsWith("Adult")).length;
  const children = passengers.filter((p) => p.type?.startsWith("Child")).length;
  const infants = passengers.filter((p) => p.type?.startsWith("Infant")).length;
  await page.goto(`/flights/book?flight=${flight.id}&cabin=${cabin}&adults=${adults}&children=${children}&infants=${infants}${extraQuery}`);
  for (const [i, p] of passengers.entries()) {
    const n = i + 1;
    const group = page.getByRole("group", { name: `Passenger ${n}` });
    if (p.type) await group.getByLabel(new RegExp(`^Passenger ${n} type`)).selectOption({ label: p.type });
    await group.getByLabel(new RegExp(`^Passenger ${n} date of birth`)).fill(p.dob);
    await group.getByLabel(new RegExp(`^Passenger ${n} first name`)).fill(p.first);
    await group.getByLabel(new RegExp(`^Passenger ${n} last name`)).fill(p.last);
    await group.getByLabel(new RegExp(`^Passenger ${n} passport or ID number`)).fill(p.document ?? `P${n}${Date.now() % 1e6}`);
    if (p.extraBags) {
      await group.getByLabel(new RegExp(`^Passenger ${n} extra bags`)).selectOption(p.extraBags);
      for (let b = 1; b <= Number(p.extraBags); b++) await group.getByLabel(new RegExp(`^Passenger ${n} extra bag ${b} weight`)).fill("20");
    }
  }
  await page.getByRole("button", { name: "Continue to checkout" }).click();
  await expect(page.getByText(/Choose your seats/)).toBeVisible({ timeout: 60_000 });
}

/** Skips (or saves) seats and opens the summary page. Returns the booking ID from the URL. */
export async function toSummary(page: Page, seats?: string[]): Promise<string> {
  if (seats?.length) {
    const inputs = page.getByRole("textbox", { name: /Seat for/ });
    for (const [i, seat] of seats.entries()) await inputs.nth(i).fill(seat);
    await page.getByRole("button", { name: "Save seats and continue" }).click();
  } else {
    await page.getByRole("button", { name: /Skip, continue without seats/ }).click();
  }
  await page.waitForURL(/\/checkout\/(flight|hotel)\/[^/]+\/summary/, { timeout: 60_000 });
  return page.url().match(/\/checkout\/(?:flight|hotel)\/([^/]+)\//)![1];
}

/** Accepts the provider policies (PAY-02) and opens the payment page. */
export async function acceptPoliciesAndContinue(page: Page) {
  await page.getByRole("checkbox", { name: /accept these policies/i }).check();
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await page.waitForURL(/\/pay$/, { timeout: 60_000 });
}

/** Pays with a Stripe test card (PAY-01). 4242... succeeds; 4000000000000002 is declined. */
export async function payWithCard(page: Page, card = "4242424242424242") {
  const frame = page.frameLocator('iframe[name^="__privateStripeFrame"]').first();
  await frame.locator('input[name="cardnumber"]').fill(card);
  await frame.locator('input[name="exp-date"]').fill("12/34");
  await frame.locator('input[name="cvc"]').fill("123");
  const postal = frame.locator('input[name="postal"]');
  if (await postal.count()) await postal.fill("12345");
  await page.getByRole("button", { name: /^Pay / }).click();
}

/** Full flight booking through the pages, paid; returns the booking ID once confirmed. */
export async function bookAndPayFlight(page: Page, flight: TestFlight, passengers: PassengerInput[] = [ADULT], cabin = "ECONOMY"): Promise<string> {
  await holdFlight(page, flight, passengers, cabin);
  const id = await toSummary(page);
  await acceptPoliciesAndContinue(page);
  await payWithCard(page);
  await page.waitForURL(/confirmation/, { timeout: 120_000 });
  return id;
}

/** Opens the hotel booking page for rooms and dates, sets adults per room, and continues: the rooms are held (HTL-18). */
export async function holdHotel(page: Page, hotelId: string, rooms: { id: string; roomNumber: string; adults?: number; children?: number }[], checkIn: string, checkOut: string): Promise<string> {
  await page.goto(`/hotels/${hotelId}/book?checkIn=${checkIn}&checkOut=${checkOut}&rooms=${rooms.map((r) => r.id).join(",")}`);
  for (const room of rooms) {
    const box = page.getByRole("checkbox", { name: new RegExp(`^Room ${room.roomNumber} `) });
    if (!(await box.isChecked())) await box.check();
    if (room.adults) await page.getByLabel(`Adults in room ${room.roomNumber}`).selectOption(String(room.adults));
    if (room.children) await page.getByRole("combobox", { name: new RegExp(`^Children .* in room ${room.roomNumber}$`) }).selectOption(String(room.children));
  }
  await page.getByRole("button", { name: "Continue to checkout" }).click();
  await page.waitForURL(/\/checkout\/hotel\/[^/]+\/summary/, { timeout: 60_000 });
  return page.url().match(/\/checkout\/hotel\/([^/]+)\//)![1];
}

/** Hotel reservation through the pages, paid; returns the reservation ID once confirmed (HTL-17). */
export async function bookAndPayHotel(page: Page, hotelId: string, rooms: { id: string; roomNumber: string; adults?: number; children?: number }[], checkIn: string, checkOut: string): Promise<string> {
  const id = await holdHotel(page, hotelId, rooms, checkIn, checkOut);
  await acceptPoliciesAndContinue(page);
  await payWithCard(page);
  await page.waitForURL(/confirmation/, { timeout: 120_000 });
  return id;
}
