// HTL requirements (Final_ SP1_Reviewed_Requirements.xlsx, Mandatory sheet).
// Every test uses the E2E hotel and its moderator; tests that book get their own new room (support/world.ts).
import { expect, test, type Page } from "@playwright/test";

import { loginThroughApi, loginThroughPage } from "../support/auth";
import { bookAndPayHotel, holdHotel } from "../support/booking";
import { env } from "../support/env";
import { smallPng } from "../support/files";
import { expectFieldError, field, findFreeRoom } from "../support/ui";
import { apiAs, createRoom, dateIn, json, notificationsText, world } from "../support/world";

test.describe.configure({ timeout: 300_000 });

const searchForm = (page: Page) => page.getByRole("form", { name: "Search hotels" });

async function searchHotels(page: Page, opts: { city?: string; country?: string; checkIn: string; checkOut: string; guests: number; rooms?: number }) {
  await page.goto("/hotels");
  const form = searchForm(page);
  if (opts.country) await form.getByLabel("Country", { exact: true }).selectOption({ label: opts.country });
  if (opts.city) await form.getByLabel("City", { exact: true }).selectOption({ label: opts.city });
  await form.getByLabel(/^Check-in/).fill(opts.checkIn);
  await form.getByLabel(/^Check-out/).fill(opts.checkOut);
  await form.getByLabel(/^Guests/).fill(String(opts.guests));
  if (opts.rooms) await form.getByLabel(/^Rooms/).fill(String(opts.rooms));
  await form.getByRole("button", { name: "Search hotels" }).click();
}

const hotelResult = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });

test.describe("Hotels", () => {
  test("HTL-01: an admin creates a hotel; its moderator edits the profile and adds photos", async ({ page, browser }) => {
    const w = await world();
    await loginThroughPage(page, env.admin());
    await page.goto("/admin/system/hotels/new");
    await field(page, "Hotel name").fill(`E2E Hotel create ${Date.now().toString(36)}`);
    await field(page, "Address").fill("2 Test Street");
    await page.getByRole("combobox", { name: "Country", exact: true }).selectOption({ label: "Egypt" });
    await field(page, "City").selectOption({ label: "Cairo" });
    await field(page, "Star class").selectOption({ index: 3 });
    await page.getByRole("button", { name: "Create hotel" }).click();
    await expect(page.getByText(/was created|created/i).first()).toBeVisible();

    const mod = await (await browser.newContext()).newPage();
    await loginThroughPage(mod, w.hotelModerator);
    await mod.goto("/hotel/profile");
    // The profile form shows the hotel's saved country, city and stars.
    await expect(mod.getByRole("combobox", { name: "Country", exact: true })).toHaveValue(/.+/);
    await expect(field(mod, "City")).toHaveValue(/.+/);
    await expect(field(mod, "Star class")).toHaveValue("4");
    await field(mod, "Description").fill(`Edited by the tests ${Date.now()}`);
    await mod.getByRole("button", { name: /Save/ }).last().click();
    await expect(mod.getByText(/saved|updated/i).first()).toBeVisible();
    const chooser = mod.waitForEvent("filechooser");
    await mod.getByRole("button", { name: "Add images" }).click();
    await (await chooser).setFiles(smallPng("hotel.png"));
    await expect(mod.getByText(/[1-5] \/ 5 images/)).toBeVisible();
    await mod.context().close();
  });

  test("HTL-02: the hotel page shows profile, amenities, check-in/out times, cancellation policy, rating and reviews, and free rooms for dates", async ({ page }) => {
    const w = await world();
    await page.goto(`/hotels/${w.hotel.id}?checkIn=${dateIn(80)}&checkOut=${dateIn(82)}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(w.hotel.name);
    const about = page.getByRole("region", { name: "About this hotel" });
    await expect(about.getByRole("list", { name: "Amenities" })).toBeVisible();
    await expect(about.getByText(/Check-in from 14:00/)).toBeVisible();
    await expect(about.getByText(/Check-out by 12:00/)).toBeVisible();
    await expect(about.getByRole("list", { name: "Cancellation policy" })).toContainText("14 or more days before check-in: 100% refund");
    await expect(page.getByText(/No ratings yet|average rating|\d(\.\d)? ?\/ ?5|★/i).first()).toBeVisible();
    await expect(page.getByRole("region", { name: "Reviews" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Free rooms" }).getByRole("listitem").first()).toBeVisible();
  });

  test("HTL-03: a moderator adds a room with a unique number, type, beds, occupancy >= 1 and price > 0", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, w.hotelModerator);
    const number = `N${Date.now().toString(36).slice(-5).toUpperCase()}`;
    const fill = async (n: string, occupancy: string, price: string) => {
      await page.goto("/hotel/rooms/new");
      await field(page, "Room number or name").fill(n);
      await field(page, "Room type").fill("Double");
      await field(page, "Beds").fill("1");
      await field(page, "Maximum guests").fill(occupancy);
      await field(page, "Price per night (USD)").fill(price);
      await page.getByRole("button", { name: "Create room" }).click();
    };
    await fill(number, "0", "90");
    await expectFieldError(page, "Maximum guests");
    await fill(number, "2", "0");
    await expectFieldError(page, "Price per night (USD)");
    await fill(number, "2", "90");
    await expect(page.getByText(/Step 2 of 2|created/i).first()).toBeVisible();
    await fill(number, "2", "90"); // the same number again
    await expect(page.getByText(/already|unique|exists/i).first()).toBeVisible();
  });

  test("HTL-04: bookable date ranges for a room must not overlap", async () => {
    const w = await world();
    const room = await createRoom();
    const hm = await apiAs(w.hotelModerator);
    const overlap = await hm.post(`/api/hotels/${w.hotel.id}/rooms/${room.id}/availability`, { data: { startDate: dateIn(100), endDate: dateIn(110) } });
    expect(overlap.ok(), "a range inside the existing one is rejected").toBeFalsy();
    expect([400, 409]).toContain(overlap.status());
  });

  test("HTL-05: a moderator edits beds, occupancy and price; existing reservations keep their price; booked dates can't be made unavailable", async ({ page, browser }) => {
    const w = await world();
    const room = await createRoom({ price: 97 });
    const user = await (await browser.newContext()).newPage();
    await loginThroughApi(user.request, env.user());
    const id = await bookAndPayHotel(user, w.hotel.id, [room], dateIn(120), dateIn(122));

    await loginThroughPage(page, w.hotelModerator);
    await page.goto(`/hotel/rooms/${room.id}`);
    await field(page, "Price per night (USD)").fill("150");
    await field(page, "Beds").fill("2");
    await page.getByRole("button", { name: "Save details" }).click();
    await expect(page.getByText(/USD 150\.00 per night/)).toBeVisible();
    // The confirmed reservation still costs 2 x 97.
    await user.goto(`/bookings/hotels/${id}`);
    await expect(user.getByText("USD 194.00").first()).toBeVisible();
    // Removing the bookable range that holds the reservation is rejected.
    await page.getByRole("button", { name: /^Remove / }).first().click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /Remove/ }).click();
    await expect(page.getByText(/cannot be removed because the room has an active reservation/i)).toBeVisible();
    await page.reload();
    await expect(page.getByRole("list", { name: "Bookable date ranges" }).getByRole("listitem")).toHaveCount(1);
    await user.context().close();
  });

  test("HTL-06: blocking, deactivating or deleting a room with a reservation is rejected; a deactivated room is not bookable", async ({ page, browser }) => {
    const w = await world();
    const room = await createRoom({ price: 98 });
    const user = await (await browser.newContext()).newPage();
    await loginThroughApi(user.request, env.user());
    await bookAndPayHotel(user, w.hotel.id, [room], dateIn(130), dateIn(132));
    await user.context().close();

    const hm = await apiAs(w.hotelModerator);
    const block = await hm.post(`/api/hotels/${w.hotel.id}/rooms/${room.id}/blocks`, { data: { startDate: dateIn(131), endDate: dateIn(131), reason: "E2E" } });
    expect(block.ok(), "blocking over a confirmed reservation is rejected").toBeFalsy();
    expect((await hm.patch(`/api/hotels/${w.hotel.id}/rooms/${room.id}/deactivate`)).ok(), "deactivating a room with a reservation is rejected").toBeFalsy();
    expect((await hm.delete(`/api/hotels/${w.hotel.id}/rooms/${room.id}`)).ok(), "deleting a room with a reservation is rejected").toBeFalsy();

    // A room without reservations can be blocked and deactivated; it then leaves search.
    const free = await createRoom({ price: 99 });
    expect((await hm.post(`/api/hotels/${w.hotel.id}/rooms/${free.id}/blocks`, { data: { startDate: dateIn(200), endDate: dateIn(201) } })).ok()).toBeTruthy();
    await loginThroughPage(page, w.hotelModerator);
    await page.goto(`/hotel/rooms/${free.id}`);
    await page.getByRole("button", { name: "Deactivate room" }).click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /Deactivate/ }).click();
    await expect(page.getByText(/Inactive|Deactivated/).first()).toBeVisible();
    await page.goto(`/hotels/${w.hotel.id}?checkIn=${dateIn(150)}&checkOut=${dateIn(151)}`);
    await expect(await findFreeRoom(page, free.roomNumber)).toHaveCount(0);
  });

  test("HTL-08: the moderator sees each room's status for a date range: Available, Booked (with reference) or Blocked", async ({ page, browser }) => {
    const w = await world();
    const room = await createRoom({ price: 96 });
    const user = await (await browser.newContext()).newPage();
    await loginThroughApi(user.request, env.user());
    await bookAndPayHotel(user, w.hotel.id, [room], dateIn(140), dateIn(142));
    await user.context().close();
    const hm = await apiAs(w.hotelModerator);
    await json(await hm.post(`/api/hotels/${w.hotel.id}/rooms/${room.id}/blocks`, { data: { startDate: dateIn(145), endDate: dateIn(146), reason: "E2E" } }), "block");

    await loginThroughPage(page, w.hotelModerator);
    await page.goto("/hotel");
    await page.getByLabel("From", { exact: true }).fill(dateIn(139));
    await page.getByLabel("To", { exact: true }).fill(dateIn(147));
    const loaded = page.waitForResponse((r) => r.url().includes(`/availability?startDate=${dateIn(139)}`));
    await page.getByRole("button", { name: "Show rooms" }).click();
    await loaded;
    await expect(page.getByRole("list", { name: "Rooms" })).toBeVisible();
    const item = page.getByRole("list", { name: "Rooms" }).getByRole("listitem").filter({ hasText: `Room ${room.roomNumber}` }).first();
    // The room list is paginated (10 per page, GEN-05).
    for (let p = 2; !(await item.count()) && p < 15; p++) {
      const next = page.getByRole("navigation", { name: "Rooms pages" }).getByRole("button", { name: "Next page" });
      if (!(await next.count()) || (await next.isDisabled())) break;
      const pageLoaded = page.waitForResponse((r) => r.url().includes(`&page=${p}`));
      await next.click();
      await pageLoaded;
      await page.waitForTimeout(500);
    }
    await expect(item).toContainText(/Available/);
    await expect(item).toContainText(/Booked/);
    await expect(item).toContainText(/HTL-[A-Z0-9]+/);
    await expect(item).toContainText(/Blocked/);
  });

  test("HTL-09: check-in and check-out times are set by the moderator and shown on the hotel page and summary", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, w.hotelModerator);
    await page.goto("/hotel/policies");
    await field(page, "Check-in from").fill("15:00");
    await page.getByRole("button", { name: "Save policies" }).click();
    await expect(page.getByText(/saved/i).first()).toBeVisible();
    await page.goto(`/hotels/${w.hotel.id}`);
    await expect(page.getByText(/Check-in from 15:00/)).toBeVisible();
    await page.goto("/hotel/policies");
    await field(page, "Check-in from").fill("14:00");
    await page.getByRole("button", { name: "Save policies" }).click();
    await expect(page.getByText(/saved/i).first()).toBeVisible();
  });

  test("HTL-10: hotel cancellation tiers need unique day thresholds (integer >= 0) and 0-100%", async () => {
    const w = await world();
    const hm = await apiAs(w.hotelModerator);
    const put = (tiers: object[]) => hm.put(`/api/hotels/${w.hotel.id}/cancellation-tiers`, { data: { tiers } });
    expect((await put([{ daysBeforeCheckIn: 7, refundPercentage: 50 }, { daysBeforeCheckIn: 7, refundPercentage: 20 }])).status()).toBe(400);
    expect((await put([{ daysBeforeCheckIn: -1, refundPercentage: 50 }])).status()).toBe(400);
    expect((await put([{ daysBeforeCheckIn: 1.5, refundPercentage: 50 }])).status()).toBe(400);
    expect((await put([{ daysBeforeCheckIn: 7, refundPercentage: 101 }])).status()).toBe(400);
    await json(
      await put([
        { daysBeforeCheckIn: 14, refundPercentage: 100 },
        { daysBeforeCheckIn: 7, refundPercentage: 50 },
        { daysBeforeCheckIn: 2, refundPercentage: 20 },
      ]),
      "valid tiers",
    );
  });

  test("HTL-11: search by city or country, dates, guests and rooms lists active hotels with enough free rooms; check-out must be after check-in", async ({ page }) => {
    const w = await world();
    await searchHotels(page, { city: "Cairo", checkIn: dateIn(90), checkOut: dateIn(92), guests: 2 });
    await expect(hotelResult(page, w.hotel.name)).toBeVisible();
    await searchHotels(page, { country: "Egypt", checkIn: dateIn(90), checkOut: dateIn(92), guests: 2 });
    await expect(hotelResult(page, w.hotel.name)).toBeVisible();
    // More rooms than the hotel has: not listed.
    await searchHotels(page, { city: "Cairo", checkIn: dateIn(90), checkOut: dateIn(92), guests: 2, rooms: 60 });
    await expect(hotelResult(page, w.hotel.name)).toHaveCount(0);
    await searchHotels(page, { city: "Cairo", checkIn: dateIn(92), checkOut: dateIn(90), guests: 2 });
    await expectFieldError(page, "Check-out");
  });

  test("HTL-12: filter by inclusive price per night and minimum rating (unrated hotels excluded); sort by price or rating", async ({ page, request }) => {
    const w = await world();
    const q = (extra: string) => request.get(`/api/hotels/search?city=${w.hotel.cityId}&checkIn=${dateIn(90)}&checkOut=${dateIn(92)}&guests=1&${extra}`);
    const names = async (extra: string) => ((await json<any>(await q(extra), "search")).items as any[]).map((h) => h.name);
    expect(await names("minPrice=80&maxPrice=80"), "80 is inside [80, 80]").toContain(w.hotel.name);
    expect(await names("minPrice=81")).not.toContain(w.hotel.name);
    expect(await names("minRating=1"), "the E2E hotel has no ratings").not.toContain(w.hotel.name);
    expect((await q("minPrice=200&maxPrice=100")).status()).toBe(400);
    await page.goto("/hotels");
    const options = (await searchForm(page).getByLabel("Sort by").locator("option").allTextContents()).join(" | ");
    expect(options).toMatch(/Price/);
    expect(options).toMatch(/Rating/);
  });

  test("HTL-15: the free rooms for the dates show type, beds, occupancy, price per night and the total stay; one or more can be selected", async ({ page }) => {
    const w = await world();
    await page.goto(`/hotels/${w.hotel.id}?checkIn=${dateIn(84)}&checkOut=${dateIn(87)}`);
    const rooms = page.getByRole("list", { name: "Free rooms" });
    const first = rooms.getByRole("listitem").filter({ hasText: `Room ${w.rooms[0].roomNumber}` });
    await expect(first).toContainText("Double");
    await expect(first).toContainText("1 bed");
    await expect(first).toContainText("Up to 2 guests");
    await expect(first).toContainText("USD 80.00 per night");
    await expect(first).toContainText("3 nights: USD 240.00");
    await first.getByRole("checkbox").check();
    await rooms.getByRole("listitem").filter({ hasText: `Room ${w.rooms[1].roomNumber}` }).getByRole("checkbox").check();
    await expect(page.getByRole("link", { name: "Book 2 selected rooms" })).toBeVisible();
  });

  test("HTL-16: one reservation for several rooms with adults and children per room; at least one adult; occupancy respected", async ({ page }) => {
    const w = await world();
    const a = await createRoom({ price: 91, maxOccupancy: 3 });
    const b = await createRoom({ price: 92, maxOccupancy: 2 });
    await loginThroughApi(page.request, env.user());
    const hold = (rooms: object[]) => page.request.post("/api/hotel-bookings", { data: { hotelId: w.hotel.id, checkIn: dateIn(160), checkOut: dateIn(161), rooms } });
    expect((await hold([{ roomId: a.id, adults: 0, children: 1 }])).status(), "no adult").toBe(400);
    expect((await hold([{ roomId: b.id, adults: 2, children: 1 }])).status(), "over occupancy").toBe(400);
    const id = await holdHotel(page, w.hotel.id, [{ ...a, adults: 2, children: 1 }, { ...b, adults: 1 }], dateIn(160), dateIn(161));
    await expect(page.getByRole("region", { name: "2 Rooms" })).toBeVisible();
    await expect(page.getByText(/3 adults, 1 child/).first()).toBeVisible();
    await expect(page.getByText("USD 183.00").first()).toBeVisible();
    expect(id).toMatch(/^[a-f0-9]{24}$/);
  });

  test("HTL-17: after payment the reservation is Confirmed with a unique reference, a confirmation page and a notification", async ({ page }) => {
    const w = await world();
    const room = await createRoom({ price: 93 });
    await loginThroughApi(page.request, env.user());
    await bookAndPayHotel(page, w.hotel.id, [room], dateIn(170), dateIn(172));
    await expect(page.getByText(/confirmed/i).first()).toBeVisible();
    const reference = (await page.locator("main").textContent())!.match(/HTL-[A-Z0-9]{8}/)![0];
    await expect.poll(() => notificationsText(env.user()), { timeout: 30_000 }).toContain(reference);
  });

  test("HTL-18: all rooms are held together for 10 minutes as one Pending Payment reservation; any conflict rejects the whole hold", async ({ browser }) => {
    const w = await world();
    const a = await createRoom({ price: 94 });
    const b = await createRoom({ price: 94 });
    const user = await apiAs(env.user());
    const other = await apiAs(env.otherUser());
    const body = (rooms: object[]) => ({ data: { hotelId: w.hotel.id, checkIn: dateIn(180), checkOut: dateIn(182), rooms } });
    // Two users try to hold room A at the same time: exactly one wins.
    const [r1, r2] = await Promise.all([user.post("/api/hotel-bookings", body([{ roomId: a.id, adults: 1, children: 0 }])), other.post("/api/hotel-bookings", body([{ roomId: a.id, adults: 1, children: 0 }]))]);
    expect([r1.ok(), r2.ok()].filter(Boolean)).toHaveLength(1);
    const held = await (r1.ok() ? r1 : r2).json();
    expect(held.status).toBe("PENDING_PAYMENT");
    const minutes = (new Date(held.holdExpiresAt).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(8.5);
    expect(minutes).toBeLessThanOrEqual(10.1);
    // A and B together: A is held, so the whole reservation is rejected and B stays free.
    const loser = r1.ok() ? other : user;
    expect((await loser.post("/api/hotel-bookings", body([{ roomId: b.id, adults: 1, children: 0 }, { roomId: a.id, adults: 1, children: 0 }]))).ok()).toBeFalsy();
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/hotels/${w.hotel.id}?checkIn=${dateIn(180)}&checkOut=${dateIn(182)}`);
    const free = page.getByRole("list", { name: "Free rooms" });
    await expect(free).toBeVisible();
    await expect(free).toBeVisible();
    await expect(await findFreeRoom(page, b.roomNumber)).toHaveCount(1);
    await page.reload();
    await expect(await findFreeRoom(page, a.roomNumber)).toHaveCount(0);
    await page.context().close();
  });

  test("HTL-20: my hotel reservations are grouped Upcoming, Past and Cancelled with reference, hotel, rooms, dates, guests, total and status", async ({ page }) => {
    await loginThroughPage(page, env.user());
    await page.goto("/bookings/hotels");
    for (const tab of ["Upcoming", "Past", "Cancelled"]) await expect(page.getByRole("tab", { name: tab })).toBeVisible();
    const first = page.getByRole("tabpanel").getByRole("listitem").first();
    await expect(first).toBeVisible();
    for (const text of [/HTL-[A-Z0-9]+/, /E2E Hotel|Hotel/, /room/i, /\d{4}|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/, /adult|guest/i, /USD \d/, /Confirmed/]) await expect(first.getByText(text).first()).toBeVisible();
    await first.getByRole("link").first().click();
    await expect(page).toHaveURL(/\/bookings\/hotels\/[a-f0-9]{24}/);
  });

  test("HTL-21: a user cancels their whole Confirmed reservation after seeing the refund from the hotel tiers on the full total", async ({ page }) => {
    const w = await world();
    const room = await createRoom({ price: 100 });
    await loginThroughApi(page.request, env.user());
    const id = await bookAndPayHotel(page, w.hotel.id, [room], dateIn(10), dateIn(12)); // 10 days before check-in -> 7-day tier: 50%
    await page.goto(`/bookings/hotels/${id}`);
    await page.getByRole("button", { name: /Cancel (this )?reservation|Cancel booking/i }).first().click();
    await expect(page.getByText(/USD 100\.00/).first()).toBeVisible(); // 50% of USD 200.00
    await expect(page.getByText(/50%/).first()).toBeVisible();
    await page.getByRole("button", { name: /^Cancel (reservation|booking)$/ }).last().click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /Cancel|Yes|Confirm/ }).last().click();
    await expect(page.getByText(/Cancelled/).first()).toBeVisible();
    await expect(page.getByText(/Refund pending|Refunded/).first()).toBeVisible();
    // The room is free again for those dates.
    await page.goto(`/hotels/${w.hotel.id}?checkIn=${dateIn(10)}&checkOut=${dateIn(12)}`);
    await expect(await findFreeRoom(page, room.roomNumber)).toHaveCount(1);
  });

  test("HTL-22: the hotel moderator sees reservations for their hotel (guest, dates, status)", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, w.hotelModerator);
    await page.goto("/hotel/reservations");
    const first = page.getByRole("listitem").filter({ hasText: /HTL-[A-Z0-9]+/ }).first();
    await expect(first).toBeVisible();
    await expect(first).toContainText(/\d{4}|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec/);
    await expect(first).toContainText(/Confirmed|Cancelled|Completed/);
    await expect(first).toContainText(/E2E|Tester|\w+ \w+/);
    // Another hotel's reservations are refused.
    const other = await apiAs(w.hotelModerator);
    const hotels = await json<any>(await (await apiAs(env.admin())).get("/api/hotels?page=1"), "hotels");
    const foreign = ((hotels.items ?? hotels) as any[]).find((h) => (h.id ?? h._id) !== w.hotel.id);
    if (foreign) expect([403, 404]).toContain((await other.get(`/api/hotels/${foreign.id ?? foreign._id}/reservations`)).status());
  });

  test("HTL-23: one rating (1-5) and review (max 1000) per Completed reservation; not before the stay is over", async () => {
    // A reservation only becomes Completed after its check-out date, which a test can't create; this checks the rules that can be.
    const user = await apiAs(env.user());
    const list = await json<any>(await user.get("/api/hotel-bookings"), "my reservations");
    const all = (list.items ?? list) as any[];
    const upcoming = all.find((r) => r.status === "CONFIRMED");
    expect(upcoming, "the user has an upcoming reservation from the other tests").toBeTruthy();
    const res = await user.post(`/api/hotel-bookings/${upcoming.id ?? upcoming._id}/review`, { data: { rating: 5, comment: "Too early" } });
    expect(res.ok(), "a stay that is not over can't be reviewed").toBeFalsy();
    const completed = all.find((r) => r.status === "COMPLETED" && !r.review);
    test.info().annotations.push({ type: "partial", description: completed ? "a Completed reservation exists" : "no Completed reservation available: the 1-5 / 1000-character / once-only rules are not checked here" });
    if (completed) {
      const rid = completed.id ?? completed._id;
      expect((await user.post(`/api/hotel-bookings/${rid}/review`, { data: { rating: 6 } })).status()).toBe(400);
      expect((await user.post(`/api/hotel-bookings/${rid}/review`, { data: { rating: 5, comment: "x".repeat(1001) } })).status()).toBe(400);
    }
  });

  test("HTL-24: a hotel's average rating, number of ratings and reviews (newest first, paginated) are public", async ({ page, request }) => {
    const w = await world();
    const search = await json<any>(await request.get(`/api/hotels/search?country=${w.hotel.countryId}&checkIn=${dateIn(90)}&checkOut=${dateIn(91)}&guests=1&minRating=1`), "rated hotels");
    const rated = (search.items as any[])[0];
    const target = rated ?? { id: w.hotel.id };
    const reviews = await json<any>(await request.get(`/api/hotels/${target.id}/reviews?page=1`), "reviews");
    for (const key of ["items", "total", "page", "totalPages"]) expect(reviews, `reviews.${key}`).toHaveProperty(key);
    expect(reviews.items.length).toBeLessThanOrEqual(10);
    const dates = (reviews.items as any[]).map((r) => new Date(r.createdAt).getTime());
    expect(dates).toEqual([...dates].sort((x, y) => y - x));
    await page.goto(`/hotels/${target.id}`);
    await expect(page.getByRole("region", { name: "Reviews" })).toBeVisible();
    if (rated) await expect(page.getByText(new RegExp(`${rated.reviewCount} (rating|review)`)).first()).toBeVisible();
  });
});
