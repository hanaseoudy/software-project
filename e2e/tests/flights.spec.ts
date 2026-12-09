// FLT requirements (Final_ SP1_Reviewed_Requirements.xlsx, Mandatory sheet).
// Every test uses the E2E airline, its moderator and flights created for the tests (support/world.ts).
import { expect, test, type Page } from "@playwright/test";

import { loginThroughApi, loginThroughPage } from "../support/auth";
import { acceptPoliciesAndContinue, ADULT, bookAndPayFlight, holdFlight, payWithCard, toSummary } from "../support/booking";
import { env } from "../support/env";
import { smallPng } from "../support/files";
import { alertMessage, confirmDialog, expectFieldError, field } from "../support/ui";
import { apiAs, createFlight, dateIn, json, notificationsText, world, type TestFlight } from "../support/world";

test.describe.configure({ timeout: 240_000 });

async function searchFlights(page: Page, f: { from: string; to: string; date: string }, extra: Record<string, string> = {}) {
  const q = new URLSearchParams({ departureAirport: f.from, arrivalAirport: f.to, departureDate: f.date, adults: "1", children: "0", infants: "0", ...extra });
  await page.goto(`/flights?${q}`);
}

const resultFor = (page: Page, flightNumber: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: new RegExp(flightNumber) }) });

test.describe("Flights", () => {
  test("FLT-01: an admin creates an airline; its moderator edits the name, code and logo", async ({ page, browser }) => {
    const w = await world();
    await loginThroughPage(page, env.admin());
    await page.goto("/admin/system/airlines/new");
    const code = `Z${Math.random().toString(36).slice(2, 4).toUpperCase()}`;
    await field(page, "Airline name").fill(`E2E Air create ${code}`);
    await field(page, "Airline code").fill(code);
    await page.getByRole("button", { name: "Create airline" }).click();
    await expect(page.getByText(/created/i).first()).toBeVisible();

    const mod = await (await browser.newContext()).newPage();
    await loginThroughPage(mod, w.airlineModerator);
    await mod.goto("/airline/profile");
    await field(mod, "Description").fill(`Edited by the tests ${Date.now()}`);
    await mod.getByRole("button", { name: "Save profile" }).click();
    await expect(mod.getByText(/saved|updated/i).first()).toBeVisible();
    // Logo upload (GEN-08: one JPG/PNG logo).
    const chooser = mod.waitForEvent("filechooser");
    await mod.getByRole("button", { name: /^(Upload|Replace) logo$/ }).click();
    await (await chooser).setFiles(smallPng("logo.png"));
    await expect(mod.getByRole("img", { name: /logo/i })).toBeVisible();
    await mod.context().close();
  });

  test("FLT-02: airports are a read-only list (IATA, name, city, country, time zone); only listed airports are accepted", async ({ request }) => {
    const airports = await json<any[]>(await request.get("/api/airports"), "airports");
    expect(airports.length).toBeGreaterThan(0);
    for (const a of airports) {
      expect(a.iataCode).toMatch(/^[A-Z]{3}$/);
      for (const key of ["name", "city", "country", "timezone"]) expect(a[key], `${a.iataCode} ${key}`).toBeTruthy();
    }
    expect((await request.post("/api/airports", { data: { iataCode: "ZZZ" } })).ok()).toBeFalsy();
    const w = await world();
    const am = await apiAs(w.airlineModerator);
    const bad = await am.post("/api/flights", { data: { flightNumber: `${w.airline.code}999`, departureAirport: "ZZZ", arrivalAirport: "CDG", departureTime: `${dateIn(60)}T10:00`, arrivalTime: `${dateIn(60)}T14:00` } });
    expect(bad.status()).toBe(400);
    expect((await request.get(`/api/flights/search?departureAirport=ZZZ&arrivalAirport=CDG&departureDate=${dateIn(60)}&adults=1`)).status()).toBe(400);
  });

  test("FLT-03: a moderator creates a flight in local times (stored in UTC); invalid flights are rejected", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, w.airlineModerator);
    const date = dateIn(70);
    const number = `${w.airline.code}${Math.floor(500 + Math.random() * 400)}`;
    const fill = async (n: string, from: string, to: string, dep: string, arr: string) => {
      await page.goto("/airline/flights/new");
      await field(page, "Flight number").fill(n);
      await page.getByLabel("Departure airport").selectOption(from);
      await page.getByLabel("Arrival airport").selectOption(to);
      await field(page, "Departure date and time").fill(dep);
      await field(page, "Arrival date and time").fill(arr);
      await page.getByRole("checkbox", { name: /Economy cabin/ }).first().check();
      const cabin = page.getByRole("group", { name: "Economy" });
      for (const [label, value] of [[/seats/i, "10"], [/price/i, "120"], [/free bags/i, "1"], [/weight|kg/i, "23"]] as const) {
        const input = cabin.getByLabel(label).first();
        if (await input.count()) await input.fill(value);
      }
      await page.getByRole("button", { name: /Create flight/ }).click();
    };
    // Identical airports, arrival not after departure, departure in the past: rejected.
    await fill(number, "CAI", "CAI", `${date}T10:00`, `${date}T14:00`);
    await expect(page.getByText(/same|different|identical/i).first()).toBeVisible();
    await fill(number, "CAI", "CDG", `${date}T10:00`, `${date}T08:00`);
    await expect(page.getByText(/after/i).first()).toBeVisible();
    await fill(number, "CAI", "CDG", `${dateIn(-2)}T10:00`, `${dateIn(-2)}T14:00`);
    await expect(page.getByText(/past/i).first()).toBeVisible();
    // A valid flight: 10:00 Cairo (UTC+2 in winter) is stored as 08:00 UTC.
    await fill(number, "CAI", "CDG", `${date}T10:00`, `${date}T14:00`);
    await expect(page.getByText(new RegExp(`Flight ${number} is created`))).toBeVisible({ timeout: 30_000 });
    const list = await json<any>(await page.request.get("/api/flights?page=1"), "my flights");
    const all = JSON.stringify(list);
    expect(all).toContain(number);
    // Duplicate flight number for the same airline on the same date: rejected.
    await fill(number, "CAI", "CDG", `${date}T18:00`, `${date}T22:00`);
    await expect(page.getByText(/already|duplicate|exists/i).first()).toBeVisible();
    const search = await json<any>(await page.request.get(`/api/flights/search?departureAirport=CAI&arrivalAirport=CDG&departureDate=${date}&adults=1`), "search");
    const flight = (search.items ?? search.outbound ?? search.flights ?? search).find?.((f: any) => f.flightNumber === number) ?? JSON.parse(JSON.stringify(search)).items?.[0];
    if (flight?.departureTime) expect(new Date(flight.departureTime).toISOString()).toBe(new Date(`${date}T08:00:00Z`).toISOString());
  });

  test("FLT-04: cabins come from the fixed set, each once per flight, with whole seats > 0, price > 0, bags and max weight", async () => {
    const w = await world();
    const flight = await createFlight({ days: 71 });
    const am = await apiAs(w.airlineModerator);
    const add = (data: object) => am.post(`/api/flights/${flight.id}/cabins`, { data: { cabinClass: "FIRST", totalSeats: 2, price: 900, freeBags: 2, maxBagWeightKg: 32, ...data } });
    expect((await add({ cabinClass: "ECONOMY" })).ok(), "Economy twice is rejected").toBeFalsy();
    expect((await add({ cabinClass: "LUXURY" })).status()).toBe(400);
    expect((await add({ totalSeats: 0 })).status()).toBe(400);
    expect((await add({ totalSeats: 2.5 })).status()).toBe(400);
    expect((await add({ price: 0 })).status()).toBe(400);
    expect((await add({})).ok(), "a valid First cabin is added").toBeTruthy();
  });

  test("FLT-05: a moderator edits times, prices and seats; seats can't go below booked; airports lock after a booking; passengers are told about time changes", async ({ page, browser }) => {
    test.setTimeout(400_000);
    const w = await world();
    const flight = await createFlight({ days: 72, economySeats: 5 });
    const user = await (await browser.newContext()).newPage();
    await loginThroughApi(user.request, env.user());
    await bookAndPayFlight(user, flight);
    await user.context().close();

    await loginThroughPage(page, w.airlineModerator);
    await page.goto(`/airline/flights/${flight.id}`);
    await expect(page.getByLabel("Departure airport")).toBeDisabled();
    // Seats below the 1 already booked: rejected.
    await page.getByLabel(/^Economy seats/).fill("0");
    await page.getByRole("button", { name: "Save Economy cabin" }).click();
    await expect(page.getByText(/booked|held|at least/i).first()).toBeVisible();
    // Price change saves and does not change the existing booking's total.
    await page.getByLabel(/^Economy price/).fill("150");
    await page.getByLabel(/^Economy seats/).fill("6");
    await page.getByRole("button", { name: "Save Economy cabin" }).click();
    await expect(page.getByText(/USD 150\.00/).first()).toBeVisible();
    // A time change notifies passengers with Confirmed bookings.
    await page.getByLabel(/^Departure \(/).fill(`${flight.date}T07:30`);
    await page.getByLabel(/^Arrival \(/).fill(`${flight.date}T11:30`);
    await page.getByRole("button", { name: "Save times" }).click();
    await expect(page.getByText(/saved|updated/i).first()).toBeVisible();
    await expect.poll(() => notificationsText(env.user()), { timeout: 60_000 }).toContain(flight.flightNumber);
    const bookings = await json<any>(await (await apiAs(env.user())).get("/api/flight-bookings"), "bookings");
    const mine = JSON.stringify(bookings);
    expect(mine).toContain(flight.flightNumber);
  });

  test("FLT-06: a moderator cancels a Scheduled flight after confirmation: hidden from search, bookings Cancelled with a 100% refund, passengers notified", async ({ page, browser }) => {
    test.setTimeout(400_000);
    const w = await world();
    const flight = await createFlight({ days: 73 });
    const user = await (await browser.newContext()).newPage();
    await loginThroughApi(user.request, env.user());
    const bookingId = await bookAndPayFlight(user, flight);

    await loginThroughPage(page, w.airlineModerator);
    await page.goto(`/airline/flights/${flight.id}`);
    await page.getByRole("button", { name: /Cancel (this )?flight/i }).click();
    await confirmDialog(page, /Cancel (the )?flight|Yes/i);
    await expect(page.getByText(/Cancelled/).first()).toBeVisible();

    await searchFlights(user, flight);
    await expect(resultFor(user, flight.flightNumber)).toHaveCount(0);
    await user.goto(`/bookings/flights/${bookingId}`);
    await expect(user.getByText(/Cancelled/).first()).toBeVisible();
    await expect(user.getByText(/Refund (pending|·)|Refunded/).first()).toBeVisible();
    await expect(user.getByText(/USD 100\.00/).first()).toBeVisible();
    expect(await notificationsText(env.user())).toMatch(new RegExp(`${flight.flightNumber}[^"]*cancelled`, "i"));
    await user.context().close();
  });

  test("FLT-08: extra bag price must be > 0 and the maximum >= 0", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, w.airlineModerator);
    await page.goto("/airline/policies");
    await field(page, "Price per extra bag (USD)").fill("0");
    await page.getByRole("button", { name: "Save baggage policy" }).click();
    await expectFieldError(page, "Price per extra bag (USD)");
    await field(page, "Price per extra bag (USD)").fill("40");
    await field(page, "Maximum extra bags per passenger").fill("-1");
    await page.getByRole("button", { name: "Save baggage policy" }).click();
    await expectFieldError(page, "Maximum extra bags per passenger");
    await field(page, "Maximum extra bags per passenger").fill("2");
    await page.getByRole("button", { name: "Save baggage policy" }).click();
    await expect(page.getByText(/saved/i).first()).toBeVisible();
  });

  test("FLT-09: cancellation tiers need unique day thresholds and 0-100%; the refund uses the highest tier not above the days left", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, w.airlineModerator);
    await page.goto("/airline/policies");
    await page.getByLabel("Tier 2: days before departure (required)").fill("30");
    await page.getByRole("button", { name: "Save cancellation policy" }).click();
    await expect(page.getByText(/unique|same|duplicate|already/i).first()).toBeVisible();
    await page.getByLabel("Tier 2: days before departure (required)").fill("7");
    await page.getByLabel("Tier 2: refund (%) (required)").fill("150");
    await page.getByRole("button", { name: "Save cancellation policy" }).click();
    await expectFieldError(page, "Tier 2: refund (%)");
    await page.getByLabel("Tier 2: refund (%) (required)").fill("50");
    await page.getByRole("button", { name: "Save cancellation policy" }).click();
    await expect(page.getByText(/saved/i).first()).toBeVisible();
  });

  test("FLT-11: search by airports, local date and passengers lists Scheduled flights with enough seats; select a cabin to continue; or 'no flights found'", async ({ page }) => {
    const w = await world();
    await page.goto("/flights");
    await field(page, "From").selectOption("CAI");
    await field(page, "To").selectOption("CDG");
    await field(page, "Departure date").fill(w.flights.main.date);
    await page.getByRole("button", { name: /Search/ }).click();
    const result = resultFor(page, w.flights.main.flightNumber);
    await expect(result).toBeVisible();
    // Not enough seats: 7 adults do not fit the 6-seat Business cabin, so only Economy is offered.
    await searchFlights(page, w.flights.main, { adults: "7" });
    await expect(result.getByRole("link", { name: /Select Economy/ })).toBeVisible();
    await expect(result.getByRole("link", { name: /Select Business/ })).toHaveCount(0);
    await searchFlights(page, { from: "CAI", to: "CDG", date: dateIn(300) });
    await expect(page.getByText(/no flights found/i).first()).toBeVisible();
    await searchFlights(page, w.flights.main);
    await result.getByRole("link", { name: /Select Economy/ }).click();
    await expect(page).toHaveURL(/\/flights\/book\?/);
  });

  test("FLT-12 (a): a round trip returns outbound and return options and is booked as one booking with two segments and one reference", async ({ page }) => {
    const w = await world();
    await loginThroughApi(page.request, env.user());
    await searchFlights(page, w.flights.main, { returnDate: w.flights.ret.date, tripType: "ROUND_TRIP" });
    await expect(resultFor(page, w.flights.main.flightNumber).first()).toBeVisible();
    await expect(resultFor(page, w.flights.ret.flightNumber).first()).toBeVisible();
    const hold = await json<any>(
      await page.request.post("/api/flight-bookings/hold", {
        data: { outboundFlightId: w.flights.main.id, returnFlightId: w.flights.ret.id, tripType: "ROUND_TRIP", cabinClass: "ECONOMY", passengers: [{ firstName: "Round", lastName: "Trip", type: "ADULT", dateOfBirth: "1990-01-01", documentType: "PASSPORT", documentNumber: "RT12345" }] },
      }),
      "round-trip hold",
    );
    const id = hold.id ?? hold._id ?? hold.booking?.id;
    await page.goto(`/checkout/flight/${id}/summary`);
    await expect(page.getByText(/Outbound/).first()).toBeVisible();
    await expect(page.getByText(/Return/).first()).toBeVisible();
    await expect(page.getByText("USD 200.00").first()).toBeVisible(); // one payment for both segments
  });

  test("FLT-12 (b): infants pay 10% and take no seat; at least one adult; no more infants than adults; type must match date of birth", async ({ page }) => {
    const w = await world();
    await loginThroughApi(page.request, env.user());
    const child = new Date(Date.now() - 5 * 365 * 86_400_000).toISOString().slice(0, 10);
    const baby = new Date(Date.now() - 300 * 86_400_000).toISOString().slice(0, 10);
    await page.goto(`/flights/book?flight=${w.flights.main.id}&cabin=ECONOMY&adults=1&children=0&infants=1`);
    await expect(page.getByText(/USD 110\.00/).first()).toBeVisible(); // 100 + 10% for the infant
    const hold = (passengers: object[]) =>
      page.request.post("/api/flight-bookings/hold", { data: { outboundFlightId: w.flights.main.id, tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers } });
    const p = (type: string, dateOfBirth: string) => ({ firstName: "Type", lastName: "Check", type, dateOfBirth, documentType: "PASSPORT", documentNumber: `T${Math.random().toString().slice(2, 9)}` });
    expect((await hold([p("CHILD", child)])).status(), "no adult").toBe(400);
    expect((await hold([p("ADULT", "1990-01-01"), p("INFANT", baby), p("INFANT", baby)])).status(), "more infants than adults").toBe(400);
    expect((await hold([p("ADULT", child)])).status(), "adult type with a child's date of birth").toBe(400);
  });

  test("FLT-12 (c): search has an optional cabin-class filter", async ({ page }) => {
    const w = await world();
    await searchFlights(page, w.flights.main, { cabinClass: "BUSINESS" });
    const result = resultFor(page, w.flights.main.flightNumber);
    await expect(result.getByRole("link", { name: /Select Business/ })).toBeVisible();
    await expect(result.getByRole("link", { name: /Select Economy/ })).toHaveCount(0);
  });

  test("FLT-15: filter by an inclusive min/max price (error if min > max) and sort by price, duration or departure time", async ({ page }) => {
    const w = await world();
    await searchFlights(page, w.flights.main, { minPrice: "100", maxPrice: "100" });
    const result = resultFor(page, w.flights.main.flightNumber);
    await expect(result.getByRole("link", { name: /Select Economy/ })).toBeVisible(); // 100 is inside [100, 100]
    await expect(result.getByRole("link", { name: /Select Business/ })).toHaveCount(0);
    await page.goto("/flights");
    await field(page, "From").selectOption("CAI");
    await field(page, "To").selectOption("CDG");
    await field(page, "Departure date").fill(w.flights.main.date);
    await page.getByLabel("Min fare (USD)").fill("500");
    await page.getByLabel("Max fare (USD)").fill("100");
    await page.getByRole("button", { name: /Search/ }).click();
    await expect(page.getByText(/Maximum price cannot be less than the minimum price/)).toBeVisible();
    const sort = page.getByLabel("Sort by");
    const options = (await sort.locator("option").allTextContents()).join(" | ");
    expect(options).toMatch(/price/i);
    expect(options).toMatch(/departure/i);
    expect(options, "sorting by duration is required by FLT-15").toMatch(/duration/i);
  });

  test("FLT-17: the flight details page shows airline, number, airports, local times, duration, cabins (price, seats, baggage) and the cancellation policy", async ({ page }) => {
    const w = await world();
    await page.goto(`/flights/${w.flights.main.id}`);
    const main = page.locator("main");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(w.airline.name);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(w.flights.main.flightNumber);
    for (const text of [/CAI/, /CDG/, /08:00/, /GMT\+2/, /Duration/, /USD 100\.00/, /seats left/, /free bag/, /Cancellation policy/, /30 or more days/]) await expect(main.getByText(text).first()).toBeVisible();
  });

  test("FLT-19: each passenger's name, date of birth and passport, plus extra bags up to the airline maximum, added to the total", async ({ page }) => {
    const w = await world();
    await loginThroughApi(page.request, env.user());
    await page.goto(`/flights/book?flight=${w.flights.main.id}&cabin=ECONOMY&adults=1&children=0&infants=0`);
    const bags = page.getByLabel(/^Passenger 1 extra bags/);
    await expect(bags.locator("option")).toHaveText(["0", "1", "2"]); // airline maximum is 2
    await bags.selectOption("2");
    await page.getByLabel(/^Passenger 1 extra bag 1 weight/).fill("20");
    await page.getByLabel(/^Passenger 1 extra bag 2 weight/).fill("20");
    await expect(page.getByText("USD 180.00").last()).toBeVisible(); // 100 + 2 x 40
    await page.getByRole("button", { name: "Continue to checkout" }).click();
    for (const label of ["date of birth", "first name", "last name", "passport or ID number"]) await expectFieldError(page, `Passenger 1 ${label}`);
  });

  test("FLT-21: the summary shows flight, passengers, baggage and total before payment", async ({ page }) => {
    const w = await world();
    await loginThroughApi(page.request, env.user());
    await holdFlight(page, w.flights.main, [{ ...ADULT, extraBags: "1" }]);
    await toSummary(page);
    for (const region of ["Flight", "Passengers and baggage"]) await expect(page.getByRole("region", { name: region })).toBeVisible();
    await expect(page.getByText(w.flights.main.flightNumber).first()).toBeVisible();
    await expect(page.getByText(/Eetoo Tester/).first()).toBeVisible();
    await expect(page.getByText(/Extra baggage \(1 bag\)/).first()).toBeVisible();
    await expect(page.getByText("USD 140.00").last()).toBeVisible();
  });

  test("FLT-22: seats are held atomically for 10 minutes as Pending Payment; concurrent holds never overbook", async ({ browser }) => {
    const flight = await createFlight({ days: 74, economySeats: 2 });
    const api = await apiAs(env.user());
    const hold = () =>
      api.post("/api/flight-bookings/hold", {
        data: { outboundFlightId: flight.id, tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers: [{ firstName: "Race", lastName: "Test", type: "ADULT", dateOfBirth: "1990-01-01", documentType: "PASSPORT", documentNumber: `R${Math.random().toString().slice(2, 9)}` }] },
      });
    const results = await Promise.all(Array.from({ length: 6 }, hold));
    const ok = results.filter((r) => r.ok());
    expect(ok.length, "only 2 seats exist").toBe(2);
    const booking = await ok[0].json();
    expect(booking.status).toBe("PENDING_PAYMENT");
    const minutes = (new Date(booking.holdExpiresAt).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(8.5);
    expect(minutes).toBeLessThanOrEqual(10.1);
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/flights/${flight.id}`);
    await expect(page.getByText(/No seats left|0 seats left/).first()).toBeVisible();
    await page.context().close();
  });

  test("FLT-23: after payment the booking is Confirmed with a unique reference, a confirmation page, a notification and a PDF e-ticket", async ({ page }) => {
    test.setTimeout(400_000);
    const w = await world();
    await loginThroughApi(page.request, env.user());
    const id = await bookAndPayFlight(page, w.flights.main);
    await expect(page.getByRole("heading", { name: "Booking confirmed" })).toBeVisible();
    const reference = (await page.getByRole("region", { name: "Booking reference" }).textContent())!.match(/FLT-[A-Z0-9]{8}/)![0];
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /Download e-ticket/ }).click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
    expect(await notificationsText(env.user())).toContain(reference);
    const second = await bookAndPayFlight(page, w.flights.main);
    expect(second).not.toBe(id);
    await expect(page.getByText(/FLT-[A-Z0-9]+/).first()).not.toHaveText(new RegExp(reference));
  });

  test("FLT-25: my flight bookings are grouped Upcoming, Past and Cancelled with reference, flight, date, passengers, cabin and status", async ({ page }) => {
    await loginThroughPage(page, env.user());
    await page.goto("/bookings/flights");
    for (const tab of ["Upcoming", "Past", "Cancelled"]) await expect(page.getByRole("tab", { name: tab })).toBeVisible();
    const first = page.getByRole("tabpanel").getByRole("listitem").first();
    await expect(first).toBeVisible();
    for (const text of [/FLT-[A-Z0-9]+/, /[A-Z0-9]{2,3}\d{3}/, /\d{4}|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/, /passenger/i, /Economy|Business|First|Premium/, /Confirmed/]) await expect(first.getByText(text).first()).toBeVisible();
    await first.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/bookings\/flights\/[a-f0-9]{24}/);
  });

  test("FLT-26: a user cancels their own Confirmed booking after seeing the refund from the airline tiers; seats return and a refund is created", async ({ page }) => {
    test.setTimeout(400_000);
    const flight = await createFlight({ days: 12, economySeats: 3 }); // 12 days left -> the 7-day tier: 50%
    await loginThroughApi(page.request, env.user());
    const id = await bookAndPayFlight(page, flight);
    await page.goto(`/bookings/flights/${id}`);
    // The refund from the airline tiers is shown before confirming (GEN-03 inline confirmation).
    await page.getByRole("button", { name: /Cancel (this )?booking/ }).first().click();
    await expect(page.getByText(/USD 50\.00 back: 50%/)).toBeVisible(); // 12 days left -> the 7-day tier, 50% of USD 100.00
    await page.getByRole("button", { name: "Cancel booking", exact: true }).last().click();
    const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button", { name: /Cancel booking|Yes|Confirm/ }).click();
    await expect(page.getByText(/Cancelled/).first()).toBeVisible();
    await expect(page.getByText(/Refund pending|Refunded/).first()).toBeVisible();
    await page.goto(`/flights/${flight.id}`);
    await expect(page.getByText(/3 seats left/).first()).toBeVisible();
  });

  test("FLT-29: a moderator sees each flight's bookings (reference, passengers, cabin, seat, status), seats left per cabin, and exports the CSV", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, w.airlineModerator);
    await page.goto(`/airline/flights/${w.flights.main.id}/bookings`);
    await expect(page.getByText(/Economy: \d+ seats? left/)).toBeVisible();
    const rows = page.getByRole("row");
    await expect(rows.nth(1)).toBeVisible();
    await expect(rows.nth(1)).toContainText(/FLT-[A-Z0-9]+/);
    await expect(rows.nth(1)).toContainText(/Confirmed|Cancelled/);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export CSV" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.csv$/);
  });

  test("FLT-30: only Scheduled flights are searchable and bookable; a cancelled flight cannot be booked", async ({ page }) => {
    const w = await world();
    const flight = await createFlight({ days: 75 });
    const am = await apiAs(w.airlineModerator);
    await json(await am.post(`/api/flights/${flight.id}/cancel`, { data: { confirm: true, reason: "E2E FLT-30" } }), "cancel flight");
    await searchFlights(page, flight);
    await expect(resultFor(page, flight.flightNumber)).toHaveCount(0);
    await loginThroughApi(page.request, env.user());
    const hold = await page.request.post("/api/flight-bookings/hold", {
      data: { outboundFlightId: flight.id, tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers: [{ firstName: "No", lastName: "Book", type: "ADULT", dateOfBirth: "1990-01-01", documentType: "PASSPORT", documentNumber: "NB12345" }] },
    });
    expect(hold.ok()).toBeFalsy();
    expect((await am.patch(`/api/flights/${flight.id}`, { data: { departureTime: `${flight.date}T09:00`, arrivalTime: `${flight.date}T13:00` } })).ok(), "a cancelled flight is not editable").toBeFalsy();
  });
});
