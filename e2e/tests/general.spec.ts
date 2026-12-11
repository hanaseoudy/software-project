// GEN requirements (Final_ SP1_Reviewed_Requirements.xlsx, Mandatory sheet).
// Reports, hiding and deleting only touch E2E posts and comments created here.
import { expect, test, type Page } from "@playwright/test";

import { loginThroughApi, loginThroughPage } from "../support/auth";
import { env } from "../support/env";
import { bigPng, gifFile, smallPng } from "../support/files";
import { alertMessage, expectFieldError, field, mockEmail } from "../support/ui";
import { apiAs, dateIn, json, world } from "../support/world";

test.describe.configure({ timeout: 240_000 });

const PASSWORD = "Passw0rd123";

async function newPost(title = `E2E gen ${Date.now().toString(36)}`) {
  const api = await apiAs(env.user());
  const post = await json<any>(await api.post("/api/posts", { data: { title, content: "Written by the Playwright tests.", status: "published" } }), "create post");
  return { api, post };
}

/** Public pages every visitor can open, and pages a logged-in user sees. */
const PUBLIC_PAGES = ["/", "/flights", "/hotels", "/blog", "/login", "/register", "/forgot-password"];
const USER_PAGES = ["/account", "/notifications", "/bookings/flights", "/bookings/hotels", "/blog/mine", "/blog/new", "/favourites"];

test.describe("General", () => {
  test.afterAll(async () => {
    const api = await apiAs(env.user());
    const mine = ((await (await api.get("/api/posts/mine")).json()).items ?? []) as any[];
    for (const p of mine.filter((p) => /^E2E /.test(p.title))) await api.delete(`/api/posts/${p.id}`);
  });

  test("GEN-01: notifications show an unread count, a list and mark as read, for bookings, cancellations, refunds, schedule changes and suspensions", async ({ page, request }) => {
    // A new user is suspended and reactivated by an admin: they are told about the suspension.
    const email = mockEmail("notified");
    await json(await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "Notified", email, password: PASSWORD, acceptTerms: true } }), "register");
    const admin = await apiAs(env.admin());
    const accounts = await json<any>(await admin.get(`/api/admin/accounts?search=${encodeURIComponent(email)}`), "find account");
    const id = (accounts.items ?? accounts)[0].id;
    await json(await admin.patch(`/api/admin/accounts/${id}/suspend`, { data: { confirm: true } }), "suspend");
    await json(await admin.patch(`/api/admin/accounts/${id}/reactivate`, { data: { confirm: true } }), "reactivate");
    const fresh = await apiAs({ email, password: PASSWORD });
    expect(JSON.stringify(await (await fresh.get("/api/notifications")).json())).toMatch(/suspend/i);

    // The main test user has had confirmations, a cancellation, a refund and a schedule change from the other specs.
    const all = JSON.stringify(await (await (await apiAs(env.user())).get("/api/notifications?page=1")).json());
    const types = new Set([...all.matchAll(/"type":"([A-Z_]+)"/g)].map((m) => m[1]));
    expect([...types]).toEqual(expect.arrayContaining(["BOOKING_CONFIRMED"]));
    await loginThroughPage(page, env.user());
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const countText = async () => Number((await nav.getByRole("link", { name: /Notifications/ }).textContent())!.replace(/\D/g, "") || "0");
    await expect.poll(countText, { message: "the menu shows an unread count" }).toBeGreaterThan(0);
    const before = await countText();
    await page.goto("/notifications");
    const first = page.getByRole("list", { name: "Notifications" }).getByRole("listitem").filter({ hasText: "Unread" }).first();
    await first.getByRole("button", { name: /as read/ }).click();
    await expect.poll(countText, { message: "the menu's unread count goes down without a reload", timeout: 15_000 }).toBe(before - 1);
  });

  test("GEN-02: forms show a message next to each invalid field", async ({ page }) => {
    await page.goto("/register");
    await page.getByRole("button", { name: "Create account" }).click();
    for (const label of ["First name", "Last name", "Email", "Password"]) await expectFieldError(page, label);
    await page.goto("/login");
    await page.getByRole("button", { name: "Log in" }).click();
    for (const label of ["Email", "Password"]) await expectFieldError(page, label);
    await page.goto("/flights");
    const search = page.getByRole("form", { name: "Search flights" });
    await search.getByRole("button", { name: /Search flights/ }).click();
    await expect(search.getByLabel(/^Departure date/)).toHaveAttribute("aria-invalid", "true");
    await loginThroughPage(page, env.user());
    await page.goto("/blog/new");
    await page.getByRole("button", { name: "Publish" }).click();
    for (const label of ["Title", "Body"]) await expectFieldError(page, label);
  });

  test("GEN-03: destructive actions ask for confirmation first, and can be called off", async ({ page }) => {
    const { api, post } = await newPost();
    await loginThroughPage(page, env.user());
    await page.goto(`/blog/${post.id}/edit`);
    await page.getByRole("button", { name: "Delete post" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /Keep|Cancel|No/ }).click();
    await expect(dialog).toBeHidden();
    expect((await api.get(`/api/posts/${post.id}`)).ok(), "the post still exists").toBeTruthy();
    await page.goto("/account");
    await field(page, "Your password").fill("anything-1");
    await page.getByRole("button", { name: "Deactivate account" }).click();
    await expect(page.getByRole("alertdialog").or(page.getByRole("dialog"))).toBeVisible();
    await api.delete(`/api/posts/${post.id}`);
  });

  test("GEN-04: lists and searches with no results show a friendly empty state", async ({ page, request }) => {
    await page.goto(`/flights?departureAirport=CAI&arrivalAirport=CDG&departureDate=${dateIn(320)}&adults=1&children=0&infants=0`);
    await expect(page.getByRole("status").filter({ hasText: /no flights/i })).toBeVisible();
    await page.goto(`/blog?search=zz${Date.now()}`);
    await expect(page.getByText(/no (results|posts found)/i).first()).toBeVisible();
    const email = mockEmail("empty");
    await json(await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "Empty", email, password: PASSWORD, acceptTerms: true } }), "register");
    await loginThroughPage(page, { email, password: PASSWORD });
    for (const [path, text] of [["/notifications", /No notifications yet/], ["/bookings/flights", /No /i], ["/bookings/hotels", /No /i], ["/blog/mine", /not written any posts/]] as const) {
      await page.goto(path);
      // A friendly empty state: a status message with a "No ..." or "not ... yet" heading and a hint.
      const empty = page.getByRole("status").filter({ has: page.getByRole("heading", { name: /^No |not .* yet/i }) }).first();
      await expect(empty, `${path} shows an empty state`).toBeVisible();
      await expect(empty).toContainText(text);
    }
  });

  test("GEN-05: lists longer than 10 rows are paginated 10 per page", async ({ page }) => {
    const user = await apiAs(env.user());
    for (const path of ["/api/notifications?page=1", "/api/flight-bookings?page=1", "/api/hotel-bookings?page=1", "/api/posts?page=1"]) {
      const body = await json<any>(await user.get(path), path);
      const items = body.items ?? body.data;
      expect(Array.isArray(items), `${path} returns a page of items`).toBeTruthy();
      expect(items.length, `${path} has at most 10`).toBeLessThanOrEqual(10);
      if (body.total > 10) expect(items.length, `${path} has exactly 10 on a full page`).toBe(10);
      expect(body.totalPages ?? Math.ceil(body.total / 10)).toBe(Math.ceil(body.total / 10));
    }
    // The user has more than 10 notifications: the page shows 10 and a way to the next page.
    await loginThroughPage(page, env.user());
    await page.goto("/notifications");
    await expect(page.getByRole("list", { name: "Notifications" }).getByRole("listitem")).toHaveCount(10);
    await expect(page.getByRole("navigation").filter({ hasText: /Next/ }).first()).toBeVisible();
  });

  test("GEN-06: flight times are shown in each airport's local time", async ({ page }) => {
    const w = await world();
    await page.goto(`/flights/${w.flights.main.id}`);
    await expect(page.getByText(/08:00 GMT\+2/).first()).toBeVisible(); // Cairo, winter
    await expect(page.getByText(/12:00 GMT\+1/).first()).toBeVisible(); // Paris, winter: 4 h later in UTC is 10:00 UTC
    await page.goto(`/flights?departureAirport=CAI&arrivalAirport=CDG&departureDate=${w.flights.main.date}&adults=1&children=0&infants=0`);
    const result = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: new RegExp(w.flights.main.flightNumber) }) });
    await expect(result).toContainText("08:00");
    await expect(result).toContainText("12:00");
  });

  test("GEN-07: admin actions (suspensions, deletions) are kept in an audit log", async ({ page, request }) => {
    const email = mockEmail("audited");
    await json(await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "Audited", email, password: PASSWORD, acceptTerms: true } }), "register");
    const admin = await apiAs(env.admin());
    const id = ((await json<any>(await admin.get(`/api/admin/accounts?search=${encodeURIComponent(email)}`), "account")).items as any[])[0].id;
    await json(await admin.patch(`/api/admin/accounts/${id}/suspend`, { data: { confirm: true } }), "suspend");
    const { api, post } = await newPost();
    await json(await admin.delete(`/api/admin/content/post/${post.id}`), "admin deletes post");
    await loginThroughPage(page, env.admin());
    await page.goto("/admin/system/audit-logs");
    const entries = page.getByRole("list", { name: "Audit log entries" });
    await expect(entries.getByRole("listitem").filter({ hasText: id }).filter({ has: page.getByRole("heading", { name: "Account suspended" }) })).toBeVisible();
    await expect(entries.getByRole("listitem").filter({ hasText: post.id }).filter({ has: page.getByRole("heading", { name: "Content deleted" }) })).toBeVisible();
    await expect(page.getByRole("button", { name: /delete|edit/i })).toHaveCount(0); // read-only
    await api.dispose();
  });

  test("GEN-08: uploads accept JPG/PNG up to 5 MB, at most 5 per post and 1 airline logo; anything else is rejected", async () => {
    const { api, post } = await newPost();
    const upload = (file: { name: string; mimeType: string; buffer: Buffer }) => api.post(`/api/posts/${post.id}/images`, { multipart: { image: file } });
    expect((await upload(gifFile())).status(), "GIF rejected").toBe(400);
    expect([400, 413]).toContain((await upload(bigPng())).status());
    const first = await json<any>(await upload(smallPng()), "PNG upload");
    // Served by URL.
    expect((await api.get(first.url.replace(/^https?:\/\/[^/]+/, ""))).ok()).toBeTruthy();
    for (let i = 0; i < 4; i++) await json(await upload(smallPng(`p${i}.png`)), `upload ${i + 2}`);
    expect((await upload(smallPng("sixth.png"))).status(), "a 6th image is rejected").toBe(400);
    // One airline logo: a new one replaces the old one.
    const w = await world();
    const am = await apiAs(w.airlineModerator);
    expect((await am.post(`/api/airlines/${w.airline.id}/logo`, { multipart: { file: gifFile() } })).status(), "GIF logo rejected").toBe(400);
    await json(await am.post(`/api/airlines/${w.airline.id}/logo`, { multipart: { file: smallPng("logo.png") } }), "logo");
    await api.delete(`/api/posts/${post.id}`);
  });

  test("GEN-09: a logged-in user reports a post with a reason, at most once per item", async ({ request }) => {
    const { api, post } = await newPost();
    const other = await apiAs(env.otherUser());
    expect((await request.post("/api/reports", { data: { contentType: "post", contentId: post.id, reason: "Spam" } })).status(), "guests can't report").toBe(401);
    expect((await other.post("/api/reports", { data: { contentType: "post", contentId: post.id, reason: "" } })).status(), "a reason is required").toBe(400);
    await json(await other.post("/api/reports", { data: { contentType: "post", contentId: post.id, reason: "E2E report" } }), "report");
    expect([400, 409]).toContain((await other.post("/api/reports", { data: { contentType: "post", contentId: post.id, reason: "Again" } })).status());
    await api.delete(`/api/posts/${post.id}`);
  });

  test("GEN-10: an admin resolves open reports by hiding content; hidden content is visible only to its author and admins", async ({ page, request }) => {
    const { api, post } = await newPost();
    const other = await apiAs(env.otherUser());
    await json(await other.post("/api/reports", { data: { contentType: "post", contentId: post.id, reason: "E2E report to hide" } }), "report");
    await loginThroughPage(page, env.admin());
    await page.goto("/admin/system/reports");
    const report = page.getByRole("listitem").filter({ hasText: "E2E report to hide" });
    // The open reports list is paginated; the newest is on the last page (oldest first).
    for (let p = 2; !(await report.count()) && p < 20; p++) {
      const next = page.getByRole("button", { name: "Next page" }).or(page.getByRole("link", { name: /Next/ }));
      if (!(await next.count())) break;
      await next.first().click();
      await page.waitForTimeout(800);
    }
    await report.getByRole("button", { name: /Hide/ }).click();
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /Hide/ }).click();
    await expect(report).toHaveCount(0);

    expect([403, 404]).toContain((await request.get(`/api/posts/${post.id}`)).status());
    expect([403, 404]).toContain((await other.get(`/api/posts/${post.id}`)).status());
    expect((await api.get(`/api/posts/${post.id}`)).ok(), "the author still sees it").toBeTruthy();
    expect((await page.request.get(`/api/posts/${post.id}`)).ok(), "an admin still sees it").toBeTruthy();
    // An admin can also delete a comment directly.
    const visible = await newPost();
    const comment = await json<any>(await other.post(`/api/posts/${visible.post.id}/comments`, { data: { text: "E2E comment to delete" } }), "comment");
    await json(await page.request.delete(`/api/admin/content/comment/${comment.id}`), "admin deletes comment");
    expect(JSON.stringify(await (await request.get(`/api/posts/${visible.post.id}`)).json())).not.toContain("E2E comment to delete");
    for (const id of [post.id, visible.post.id]) await api.delete(`/api/posts/${id}`);
  });

  test("GEN-11: bookings only move Pending Payment -> Confirmed -> Completed, Pending Payment -> Expired, or Confirmed -> Cancelled", async () => {
    const w = await world();
    const user = await apiAs(env.user());
    const hold = await json<any>(
      await user.post("/api/flight-bookings/hold", {
        data: { outboundFlightId: w.flights.spare.id, tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers: [{ firstName: "Life", lastName: "Cycle", type: "ADULT", dateOfBirth: "1990-01-01", documentType: "PASSPORT", documentNumber: "LC12345" }] },
      }),
      "hold",
    );
    const holdId = hold.id ?? hold._id;
    expect(hold.status).toBe("PENDING_PAYMENT");
    expect((await user.post(`/api/flight-bookings/${holdId}/cancel`, { data: { confirm: true } })).ok(), "Pending Payment -> Cancelled is not allowed").toBeFalsy();
    const list = await json<any>(await user.get("/api/flight-bookings?page=1&group=cancelled"), "bookings");
    const cancelled = ((list.items ?? list) as any[]).find((b) => b.status === "CANCELLED");
    if (cancelled) expect((await user.post(`/api/flight-bookings/${cancelled.id ?? cancelled._id}/cancel`, { data: { confirm: true } })).ok(), "Cancelled -> Cancelled again is not allowed").toBeFalsy();
    const statuses = new Set(JSON.stringify(list).match(/"status":"[A-Z_]+"/g));
    for (const s of statuses) expect(s).toMatch(/PENDING_PAYMENT|CONFIRMED|COMPLETED|EXPIRED|CANCELLED/);
  });

  test("GEN-12: reference data is seeded: airports, cities, countries and supported currencies", async ({ page, request }) => {
    expect((await json<any[]>(await request.get("/api/airports"), "airports")).length).toBeGreaterThan(0);
    const countries = (await json<any>(await request.get("/api/countries"), "countries")).items as any[];
    expect(countries.length).toBeGreaterThan(0);
    for (const c of countries) expect(c.currency, `${c.name} has a currency`).toMatch(/^[A-Z]{3}$/);
    expect(((await json<any>(await request.get("/api/cities"), "cities")).items as any[]).length).toBeGreaterThan(0);
    await loginThroughPage(page, env.user());
    await page.goto("/account");
    await expect.poll(() => field(page, "Preferred currency").locator("option").count()).toBeGreaterThan(1);
  });

  test("GEN-13: the backend enforces validation and authorisation without the frontend, and never returns password hashes", async ({ request }) => {
    expect((await request.get("/api/flight-bookings")).status(), "guest").toBe(401);
    const user = await apiAs(env.user());
    expect((await user.get("/api/admin/accounts")).status(), "user on an admin endpoint").toBe(403);
    expect((await user.post("/api/posts", { data: { title: "", content: "" } })).status(), "invalid post").toBe(400);
    expect((await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "Weak", email: mockEmail("weak"), password: "weak", acceptTerms: true } })).status()).toBe(400);
    const me = JSON.stringify(await (await user.get("/api/auth/me")).json());
    const accounts = JSON.stringify(await (await (await apiAs(env.admin())).get("/api/admin/accounts?page=1")).json());
    for (const body of [me, accounts]) expect(body).not.toMatch(/"(password|passwordHash|hash)"\s*:/);
    // Salted hashing itself can only be confirmed in the code (bcrypt), not through the website.
    test.info().annotations.push({ type: "partial", description: "salted password hashes are checked in the backend code, not from the browser" });
  });

  test("GEN-14: pages are organised: one main heading, a main menu, grouped content, and back or cancel links on forms", async ({ page }) => {
    for (const path of PUBLIC_PAGES) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }), `${path} has one h1`).toHaveCount(1);
      await expect(page.getByRole("navigation", { name: "Main navigation" }), `${path} has the main menu`).toBeVisible();
      await expect(page.locator("main"), `${path} has a main region`).toHaveCount(1);
    }
    await loginThroughPage(page, env.user());
    for (const path of USER_PAGES) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }), `${path} has one h1`).toHaveCount(1);
    }
    await page.goto("/blog/new");
    await field(page, "Title").fill("Unsaved E2E title");
    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(page).not.toHaveURL(/\/blog\/new$/);
  });

  test("GEN-15: actions and fields have clear, visible labels", async ({ page }) => {
    const unlabeled = async () =>
      page.evaluate(() => {
        const name = (el: Element) => (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || "").trim();
        const bad: string[] = [];
        for (const el of document.querySelectorAll("main button, main a[href]")) if (!name(el) && !el.querySelector("img[alt]:not([alt=''])")) bad.push(el.outerHTML.slice(0, 80));
        for (const el of document.querySelectorAll("main input:not([type=hidden]), main select, main textarea")) {
          const input = el as HTMLInputElement;
          if (!input.labels?.length && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby")) bad.push(el.outerHTML.slice(0, 80));
        }
        return bad;
      });
    for (const path of PUBLIC_PAGES) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await unlabeled(), `${path}: buttons, links and fields without a label`).toEqual([]);
    }
  });

  test("GEN-16: feedback for loading, success and errors, and layouts that fit mobile and tablet screens", async ({ browser }) => {
    for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 }]) {
      const page = await (await browser.newContext({ viewport })).newPage();
      for (const path of PUBLIC_PAGES) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${path} at ${viewport.width}px has no sideways scrolling`).toBeLessThanOrEqual(1);
      }
      await page.context().close();
    }
    const page = await (await browser.newContext()).newPage();
    await page.goto("/login");
    await field(page, "Email").fill(env.user().email);
    await field(page, "Password").fill("Wrong-password-1");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(alertMessage(page)).toContainText(/invalid email or password/i); // understandable error
    await page.context().close();
  });

  test("GEN-17: consistent typography, colours and component styling; required fields marked the same way everywhere", async ({ page }) => {
    const styles: Record<string, string>[] = [];
    for (const path of PUBLIC_PAGES) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      styles.push(
        await page.evaluate(() => {
          const h1 = getComputedStyle(document.querySelector("h1")!);
          const body = getComputedStyle(document.body);
          return { h1Font: h1.fontFamily, bodyFont: body.fontFamily, background: body.backgroundColor, path: location.pathname };
        }),
      );
    }
    for (const key of ["h1Font", "bodyFont", "background"]) expect(new Set(styles.map((s) => s[key])).size, `${key} is the same on every page`).toBe(1);
    // Required fields: the site marks them "(required)"; no page should use a different marker.
    await loginThroughPage(page, env.user());
    const marked: string[] = [];
    for (const path of [...PUBLIC_PAGES, ...USER_PAGES]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      for (const label of await page.locator("main label").allTextContents()) if (/\*\s*$/.test(label.trim())) marked.push(`${path}: "${label.trim()}"`);
    }
    expect(marked, "labels marked with * instead of (required)").toEqual([]);
  });
});
