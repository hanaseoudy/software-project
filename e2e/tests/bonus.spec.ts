// Bonus requirements (Final_ SP1_Reviewed_Requirements.xlsx, Bonus sheet).
// ITN-27 and ITN-28 are left out on purpose (itinerary pages are not ready); BON-02 is tested for hotels only.
import { expect, test } from "@playwright/test";

import { loginThroughApi, loginThroughPage } from "../support/auth";
import { acceptPoliciesAndContinue, ADULT, bookAndPayFlight, holdFlight, payWithCard } from "../support/booking";
import { env } from "../support/env";
import { field, mockEmail } from "../support/ui";
import { apiAs, createFlight, dateIn, json, world } from "../support/world";

test.describe.configure({ timeout: 300_000 });

const PASSWORD = "Passw0rd123";
const passenger = (n = "B1") => ({ firstName: "Bonus", lastName: "Tester", type: "ADULT", dateOfBirth: "1990-01-01", documentType: "PASSPORT", documentNumber: `${n}${Date.now() % 1e6}` });

test.describe("Bonus", () => {
  // Delete E2E posts and itineraries a failed test left behind.
  test.afterAll(async () => {
    const api = await apiAs(env.user());
    const posts = ((await (await api.get("/api/posts/mine")).json()).items ?? []) as any[];
    for (const p of posts.filter((p) => /^E2E /.test(p.title))) await api.delete(`/api/posts/${p.id}`);
    const itineraries = await (await api.get("/api/itineraries")).json().catch(() => ({}));
    for (const i of ((itineraries.items ?? itineraries) as any[]).filter?.((i: any) => /^E2E /.test(i.title)) ?? []) await api.delete(`/api/itineraries/${i.id ?? i._id}`);
    await api.dispose();
  });

  test("ACC-02: booking is blocked until the email is verified; a bad verification link is rejected", async ({ request }) => {
    const email = mockEmail("unverified");
    await json(await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "Unverified", email, password: PASSWORD, acceptTerms: true } }), "register");
    const w = await world();
    const user = await apiAs({ email, password: PASSWORD });
    const hold = await user.post("/api/flight-bookings/hold", { data: { outboundFlightId: w.flights.main.id, tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers: [passenger()] } });
    expect(hold.status(), "an unverified user can't book").toBe(403);
    expect(await hold.text()).toMatch(/verif/i);
    expect((await request.get("/api/auth/verify-email?token=not-a-real-token")).ok()).toBeFalsy();
    test.info().annotations.push({ type: "partial", description: "the verification email itself needs a test inbox (SMTP), so receiving and clicking the link is not checked" });
  });

  test("ACC-07: a reset request does not reveal whether the email exists; an invalid reset token is rejected", async ({ page, request }) => {
    const known = await request.post("/api/auth/forgot-password", { data: { email: env.otherUser().email } });
    const unknown = await request.post("/api/auth/forgot-password", { data: { email: mockEmail("nobody") } });
    expect(known.status()).toBe(unknown.status());
    expect(await known.text()).toBe(await unknown.text());
    expect((await request.post("/api/auth/reset-password", { data: { token: "not-a-real-token", newPassword: "Newpassw0rd1" } })).ok()).toBeFalsy();
    await page.goto("/forgot-password");
    await field(page, "Email").fill(mockEmail("nobody"));
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByText(/if .*account|we('ve| have) sent|check your (email|inbox)/i).first()).toBeVisible();
    test.info().annotations.push({ type: "partial", description: "the 30-minute expiry, single use and 'a newer request invalidates the old link' need the emailed token (test inbox)" });
  });

  test("GEN-01-B: notifications and moderator invitations are also sent by email", async () => {
    test.skip(true, "Needs a test inbox (SMTP) to read the emails; the browser can't see them. Check manually in the team's test inbox.");
  });

  test("FLT-27: a user changes a Confirmed booking to another flight on the same route and cabin, paying the fare difference", async ({ page }) => {
    const from = await createFlight({ days: 95, economyPrice: 100 });
    const to = await createFlight({ days: 96, economyPrice: 150 });
    const cheaper = await createFlight({ days: 97, economyPrice: 80 });
    await loginThroughApi(page.request, env.user());
    const id = await bookAndPayFlight(page, from);
    // A cheaper flight gives a refund of the difference.
    const refundQuote = JSON.stringify(await (await page.request.get(`/api/flight-bookings/${id}/change-quote?outboundFlightId=${cheaper.id}`)).json());
    expect(refundQuote).toMatch(/20/);
    // Change to the dearer flight through the page and pay USD 50.
    await page.goto(`/bookings/flights/${id}/change`);
    await page.getByLabel("Outbound flight: date of the new flight").fill(to.date);
    await page.getByRole("button", { name: "Find outbound flights" }).click();
    await page.getByRole("radio", { name: new RegExp(to.flightNumber) }).or(page.getByRole("button", { name: new RegExp(`(Choose|Select).*${to.flightNumber}`) })).first().click();
    await page.getByRole("button", { name: "Check the new price" }).click();
    await expect(page.getByText(/USD 50\.00/).first()).toBeVisible();
    await expect(page.getByText("You would pay USD 50.00 more.")).toBeVisible();
    await page.getByRole("button", { name: "Continue to payment" }).click();
    await payWithCard(page);
    await expect.poll(async () => JSON.stringify(await (await page.request.get(`/api/flight-bookings/${id}`)).json()), { timeout: 120_000 }).toContain(to.flightNumber);
  });

  test("FLT-28: passengers choose seats; a seat taken on the flight can't be chosen again", async ({ page }) => {
    const flight = await createFlight({ days: 98 });
    await loginThroughApi(page.request, env.user());
    await holdFlight(page, flight, [ADULT]);
    await page.getByRole("textbox", { name: /Seat for/ }).or(page.getByLabel(/Seat for|Row number/)).first().fill("12A");
    await page.getByRole("button", { name: "Save seats and continue" }).click();
    await page.waitForURL(/\/summary$/, { timeout: 60_000 });
    const bookingId = page.url().match(/\/checkout\/flight\/([^/]+)\//)![1];
    const saved = await json<any>(await page.request.get(`/api/flight-bookings/${bookingId}/seats`), "booking seats");
    expect(saved.passengers[0].seatNumber, "the chosen seat is saved").toBe("12A");
    await acceptPoliciesAndContinue(page);
    await payWithCard(page);
    await page.waitForURL(/confirmation/, { timeout: 120_000 });
    // Someone else can't take 12A.
    const other = await apiAs(env.otherUser());
    const hold = await json<any>(await other.post("/api/flight-bookings/hold", { data: { outboundFlightId: flight.id, tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers: [passenger("S2")] } }), "other hold");
    const booking = await json<any>(await other.get(`/api/flight-bookings/${hold.id ?? hold._id}`), "other booking");
    const passengerId = booking.passengers[0].id ?? booking.passengers[0]._id;
    const taken = await other.patch(`/api/flight-bookings/${hold.id ?? hold._id}/seat`, { data: { passengers: [{ passengerId, seatNumber: "12A" }] } });
    expect([400, 409]).toContain(taken.status());
  });

  test("HTL-26: a hotel moderator replies to a review of their hotel", async ({ page }) => {
    const w = await world();
    const reviews = await json<any>(await page.request.get(`/api/hotels/${w.hotel.id}/reviews?page=1`), "reviews");
    const user = await apiAs(env.user());
    expect([403, 404]).toContain((await user.post(`/api/reviews/000000000000000000000000/reply`, { data: { text: "Not a moderator" } })).status());
    if (!reviews.items.length) {
      test.info().annotations.push({ type: "partial", description: "the E2E hotel has no reviews (a review needs a Completed stay, which a test can't create), so the reply itself is not checked" });
      await loginThroughPage(page, w.hotelModerator);
      await page.goto("/hotel/reviews");
      await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();
      return;
    }
    await loginThroughPage(page, w.hotelModerator);
    await page.goto("/hotel/reviews");
    const review = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: /Reply/ }) }).first();
    await review.getByRole("button", { name: /Reply/ }).click();
    await review.getByRole("textbox").fill("Thank you for staying with us (E2E)");
    await review.getByRole("button", { name: /Send|Save|Post/ }).click();
    await expect(review).toContainText("Thank you for staying with us (E2E)");
  });

  test("BLG-13: an author attaches one of their itineraries to a post", async ({ page }) => {
    const api = await apiAs(env.user());
    const itinerary = await json<any>(await api.post("/api/itineraries", { data: { title: `E2E itinerary ${Date.now().toString(36)}`, countryIds: ["EG"], startDate: dateIn(60) } }), "itinerary");
    const itineraryId = itinerary.id ?? itinerary._id;
    const post = await json<any>(await api.post("/api/posts", { data: { title: `E2E post with itinerary ${Date.now().toString(36)}`, content: "x", status: "published" } }), "post");
    await loginThroughPage(page, env.user());
    await page.goto(`/blog/${post.id}/edit`);
    await page.getByRole("button", { name: "Choose an itinerary" }).click();
    const select = page.getByRole("combobox", { name: "Itinerary" });
    const label = (await select.locator("option").allTextContents()).find((o) => o.startsWith(itinerary.title))!;
    await select.selectOption({ label });
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect.poll(async () => JSON.stringify(await (await api.get(`/api/posts/${post.id}`)).json()), { timeout: 30_000 }).toContain(itineraryId);
    await page.goto(`/blog/${post.id}`);
    await expect(page.getByText(itinerary.title).first()).toBeVisible();
    await api.delete(`/api/posts/${post.id}`);
    await api.delete(`/api/itineraries/${itineraryId}`);
  });

  test("BON-01: the admin analytics dashboard shows bookings and revenue per provider for a chosen period", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, env.admin());
    await page.goto("/admin/system/analytics");
    const totals = page.getByRole("region", { name: /Totals/ });
    await expect(totals.getByText("Bookings", { exact: true })).toBeVisible();
    await expect(totals.getByText("Revenue", { exact: true })).toBeVisible();
    await page.getByLabel("Provider type").selectOption({ label: "Hotels only" });
    await page.getByRole("button", { name: "Show results" }).click();
    const row = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: w.hotel.name }) });
    await expect(row).toBeVisible();
    await expect(row).toContainText(/USD [\d,]+\.\d{2}/);
    await expect(page.getByRole("row").filter({ has: page.getByRole("rowheader") }).filter({ hasText: "Airline" })).toHaveCount(0);
    // A period with no bookings yet: the E2E hotel is not listed.
    await page.getByLabel("From", { exact: true }).fill("2020-01-01");
    await page.getByLabel("To", { exact: true }).fill("2020-01-31");
    await page.getByRole("button", { name: "Show results" }).click();
    await expect(row).toHaveCount(0);
  });

  test("BON-02 (hotels): a user saves a hotel to favourites, sees it in the list and removes it", async ({ page }) => {
    const w = await world();
    await loginThroughPage(page, env.otherUser());
    await page.goto(`/hotels/${w.hotel.id}`);
    const save = page.locator("main").getByRole("button", { name: /^(Save|Saved)$/ });
    if ((await save.textContent())?.trim() === "Saved") await save.click(); // start from not saved
    await expect(save).toHaveText("Save");
    await save.click();
    await expect(save).toHaveText("Saved");
    await page.goto("/favourites");
    const item = page.getByRole("list", { name: "My favourites" }).getByRole("listitem").filter({ hasText: w.hotel.name });
    await expect(item).toBeVisible();
    await expect(item).toContainText("Hotel");
    await item.getByRole("button", { name: /Remove/ }).click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /Remove/ }).click();
    await expect(item).toHaveCount(0);
  });
});
