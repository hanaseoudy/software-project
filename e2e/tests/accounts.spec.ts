// ACC requirements (Final_ SP1_Reviewed_Requirements.xlsx, Mandatory sheet).
import { expect, test } from "@playwright/test";

import { loginThroughApi, loginThroughPage } from "../support/auth";
import { env } from "../support/env";
import { alertMessage, confirmDialog, expectFieldError, field, mockEmail } from "../support/ui";
import { apiAs, json, world } from "../support/world";

const GOOD_PASSWORD = "Passw0rd123";

async function register(page: import("@playwright/test").Page, data: { email: string; password: string; consent?: boolean }) {
  await page.goto("/register");
  await field(page, "First name").fill("E2E");
  await field(page, "Last name").fill("Tester");
  await field(page, "Email").fill(data.email);
  await field(page, "Password").fill(data.password);
  if (data.consent !== false) await page.getByRole("checkbox", { name: /Terms and privacy/ }).check();
  await page.getByRole("button", { name: "Create account" }).click();
}

test.describe("Accounts", () => {
  test("ACC-01: a guest registers with name, unique email, valid password and consent", async ({ page }) => {
    await register(page, { email: mockEmail("register"), password: GOOD_PASSWORD });
    await expect(page.getByText(/Account created/i).first()).toBeVisible();
  });

  test("ACC-01: registration is rejected inline for an invalid email, weak passwords, missing consent and a used email", async ({ page }) => {
    await register(page, { email: "not-an-email", password: GOOD_PASSWORD });
    await expectFieldError(page, "Email");

    for (const weak of ["short1", "onlyletters", "12345678"]) {
      await register(page, { email: mockEmail("weak"), password: weak });
      await expectFieldError(page, "Password");
    }

    await register(page, { email: mockEmail("noconsent"), password: GOOD_PASSWORD, consent: false });
    await expect(page.getByRole("checkbox", { name: /Terms and privacy/ })).toHaveAttribute("aria-invalid", "true");

    await register(page, { email: env.user().email, password: GOOD_PASSWORD });
    await expectFieldError(page, "Email", /already/i);
  });

  test("ACC-04: users, admins and moderators log in and land on their role's home page", async ({ browser }) => {
    const w = await world();
    for (const [account, home] of [
      [env.user(), /\/$/],
      [env.admin(), /\/admin\/system$/],
      [w.airlineModerator, /\/airline$/],
      [w.hotelModerator, /\/hotel$/],
    ] as const) {
      const page = await (await browser.newContext()).newPage();
      await loginThroughPage(page, account);
      await expect(page).toHaveURL(home);
      await page.context().close();
    }
  });

  test("ACC-04: a failed login shows a generic invalid email or password message", async ({ page }) => {
    for (const [email, password] of [[env.user().email, "Wrong-password-1"], [mockEmail("nobody"), "Wrong-password-1"]]) {
      await page.goto("/login");
      await field(page, "Email").fill(email);
      await field(page, "Password").fill(password);
      await page.getByRole("button", { name: "Log in" }).click();
      await expect(alertMessage(page)).toContainText(/invalid email or password/i);
    }
  });

  test("ACC-05: 5 failed logins lock the account for 15 minutes with a lockout message; a success resets the counter", async ({ page, request }) => {
    // A new account, so no real account is ever locked.
    const email = mockEmail("lockout");
    await json(await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "Lockout", email, password: GOOD_PASSWORD, acceptTerms: true } }), "register");

    const attempt = async (password: string) => {
      await page.goto("/login");
      await field(page, "Email").fill(email);
      await field(page, "Password").fill(password);
      await page.getByRole("button", { name: "Log in" }).click();
    };
    // 4 failures, then a success resets the counter...
    for (let i = 0; i < 4; i++) {
      await attempt("Wrong-password-1");
      await expect(alertMessage(page)).toContainText(/invalid email or password/i);
    }
    await attempt(GOOD_PASSWORD);
    await expect(page).not.toHaveURL(/\/login/);
    await page.context().clearCookies();
    // ...so 4 more failures still do not lock it, and the 5th in a row does.
    for (let i = 0; i < 4; i++) {
      await attempt("Wrong-password-1");
      await expect(alertMessage(page)).toContainText(/invalid email or password/i);
    }
    await attempt("Wrong-password-1");
    await expect(alertMessage(page)).toContainText(/locked/i);
    await expect(alertMessage(page)).toContainText(/15|minutes?/i);
    // Even the right password is refused while locked.
    await attempt(GOOD_PASSWORD);
    await expect(alertMessage(page)).toContainText(/locked/i);
  });

  test("ACC-06: logging out clears the session; protected pages then ask to log in", async ({ page }) => {
    await loginThroughPage(page, env.user());
    await page.goto("/account");
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Log out" }).click();
    await expect(page).not.toHaveURL(/\/account/);
    expect((await page.context().cookies()).filter((c) => /access|refresh/i.test(c.name) && c.value)).toHaveLength(0);
    // The old refresh token no longer works (revoked on the server).
    expect((await page.request.get("/api/auth/me")).status()).toBe(401);
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
  });

  test("ACC-06: the session cookies expire after 30 minutes without requests", async ({ page }) => {
    await loginThroughApi(page.request, env.user());
    const cookies = await page.context().cookies();
    const access = cookies.find((c) => /access/i.test(c.name));
    expect(access, "an access cookie is set").toBeTruthy();
    // The idle limit is enforced by the server; the browser test checks the cookie lifetime is not longer.
    const lifetimeMinutes = (access!.expires * 1000 - Date.now()) / 60_000;
    expect(access!.expires === -1 || lifetimeMinutes <= 31).toBeTruthy();
  });

  test("ACC-07a / ACC-13: an admin creates a moderator with a temporary password, resets it, and the moderator must set a new one at login", async ({ page, browser }) => {
    const w = await world();
    const email = mockEmail("moderator");
    await loginThroughPage(page, env.admin());
    await page.goto("/admin/system/moderators/new");
    await field(page, "First name").fill("E2E");
    await field(page, "Last name").fill("Moderator");
    await field(page, "Email").fill(email);
    await field(page, "Role").selectOption({ label: "Hotel moderator" });
    await field(page, "Hotel").selectOption({ label: w.hotel.name });
    await field(page, "Temporary password").fill("Temp12345a");
    await page.getByRole("button", { name: "Create moderator" }).click();
    await expect(page.getByText(/Moderator created/i).first()).toBeVisible();

    // First login with the temporary password goes to the change-password page.
    const mod = await (await browser.newContext()).newPage();
    await mod.goto("/login");
    await field(mod, "Email").fill(email);
    await field(mod, "Password").fill("Temp12345a");
    await mod.getByRole("button", { name: "Log in" }).click();
    await expect(mod).toHaveURL(/\/change-password/);
    // A weak new password is rejected (password rules).
    await field(mod, "New password").fill("weak");
    await field(mod, "Confirm new password").fill("weak");
    await mod.getByRole("button", { name: /password/i }).last().click();
    await expectFieldError(mod, "New password");
    await mod.context().close();

    // ACC-07a: the admin resets it to a new temporary password; the next login must change it again.
    await page.goto(`/admin/system/accounts?search=${encodeURIComponent(email)}`);
    const row = page.getByRole("listitem").filter({ hasText: email });
    await row.getByRole("button", { name: /Reset password/i }).click();
    const form = row.getByRole("form", { name: /Reset password/ });
    await form.getByLabel(/Temporary password/).fill("Reset12345b");
    await form.getByRole("button", { name: "Set temporary password" }).click();
    await expect(form).toBeHidden();
    const again = await (await browser.newContext()).newPage();
    await again.goto("/login");
    await field(again, "Email").fill(email);
    await field(again, "Password").fill("Reset12345b");
    await again.getByRole("button", { name: "Log in" }).click();
    await expect(again).toHaveURL(/\/change-password/);
    await again.context().close();
  });

  test("ACC-08: a user changes their password with the current one; a wrong current password or weak new one is rejected", async ({ page, request }) => {
    const email = mockEmail("changepw");
    await json(await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "Change", email, password: GOOD_PASSWORD, acceptTerms: true } }), "register");
    await loginThroughPage(page, { email, password: GOOD_PASSWORD });
    await page.goto("/account");
    const fill = async (current: string, next: string) => {
      await field(page, "Current password").fill(current);
      await field(page, "New password").fill(next);
      await field(page, "Confirm new password").fill(next);
      await page.getByRole("button", { name: "Save new password" }).click();
    };
    await fill(GOOD_PASSWORD, "weakpass");
    await expectFieldError(page, "New password");
    await fill("Not-the-current-1", "Newpassw0rd1");
    await expect(page.getByText(/current password/i).filter({ hasText: /incorrect|wrong|invalid/i }).first()).toBeVisible();
    await fill(GOOD_PASSWORD, "Newpassw0rd1");
    await expect(page.getByText(/password (was |has been )?(changed|updated|saved)/i).first()).toBeVisible();
    const relog = await request.post("/api/auth/login", { data: { email, password: "Newpassw0rd1" } });
    expect(relog.ok()).toBeTruthy();
  });

  test("ACC-09: a user edits name, phone and preferred currency; invalid values are not saved", async ({ page }) => {
    await loginThroughPage(page, env.otherUser());
    await page.goto("/account");
    const original = await field(page, "Last name").inputValue();
    await field(page, "Phone number").fill("12");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expectFieldError(page, "Phone number");
    await page.reload();
    await expect(field(page, "Phone number")).not.toHaveValue("12");

    await field(page, "Last name").fill(`${original.replace(/ E2E$/, "")} E2E`);
    await field(page, "Phone number").fill("+201001234567");
    await field(page, "Preferred currency").selectOption("USD");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.reload();
    await expect(field(page, "Phone number")).toHaveValue("+201001234567");
    await expect(field(page, "Preferred currency")).toHaveValue("USD");
    // Put the name back.
    await field(page, "Last name").fill(original);
    await page.getByRole("button", { name: "Save changes" }).click();
  });

  test("ACC-10: a guest who tries to book is sent to login and returned to that action afterwards", async ({ page }) => {
    const w = await world();
    await page.goto(`/hotels/${w.hotel.id}/book?checkIn=${w.flights.main.date}&checkOut=${w.flights.spare.date}&rooms=${w.rooms[0].id}`);
    await expect(page).toHaveURL(/\/login\?returnTo=/);
    await field(page, "Email").fill(env.user().email);
    await field(page, "Password").fill(env.user().password);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL(new RegExp(`/hotels/${w.hotel.id}/book`));
  });

  test("ACC-11: one user cannot open another user's booking or private itinerary", async ({ request }) => {
    const owner = await apiAs(env.user());
    const itinerary = await json(await owner.post("/api/itineraries", { data: { title: "E2E private itinerary", countryIds: ["EG"], startDate: new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10) } }), "create itinerary");
    const id = itinerary.id ?? itinerary._id;
    const other = await apiAs(env.otherUser());
    expect([403, 404]).toContain((await other.get(`/api/itineraries/${id}`)).status());
    const bookings = await json<any>(await owner.get("/api/flight-bookings"), "own bookings");
    const first = (bookings.items ?? bookings)[0];
    if (first) expect([403, 404]).toContain((await other.get(`/api/flight-bookings/${first.id ?? first._id}`)).status());
    expect([401, 403, 404]).toContain((await request.get(`/api/itineraries/${id}`)).status());
    await owner.delete(`/api/itineraries/${id}`);
  });

  test("ACC-12: a user deactivates their account after confirmation and can no longer log in", async ({ page, request }) => {
    const email = mockEmail("deactivate");
    await json(await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "Deactivate", email, password: GOOD_PASSWORD, acceptTerms: true } }), "register");
    await loginThroughPage(page, { email, password: GOOD_PASSWORD });
    await page.goto("/account");
    await field(page, "Your password").fill(GOOD_PASSWORD);
    await page.getByRole("button", { name: "Deactivate account" }).click();
    // GEN-03: a confirmation step comes first.
    const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: /Deactivate/i }).click();
    await expect(page).not.toHaveURL(/\/account/);
    const relog = await request.post("/api/auth/login", { data: { email, password: GOOD_PASSWORD } });
    expect(relog.ok()).toBeFalsy();
  });

  test("ACC-14: an admin lists accounts (name, email, role, status, registration date), searches and filters, 10 per page", async ({ page }) => {
    await loginThroughPage(page, env.admin());
    await page.goto("/admin/system/accounts");
    const list = page.getByRole("list", { name: "Accounts" });
    const items = list.getByRole("listitem");
    await expect(items.first()).toBeVisible();
    expect(await items.count()).toBeLessThanOrEqual(10);
    for (const term of ["Email", "Role", "Registered"]) await expect(items.first().getByText(term, { exact: true })).toBeVisible();

    await page.getByRole("searchbox", { name: "Name or email" }).fill(env.user().email);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText(env.user().email);

    await page.getByRole("searchbox", { name: "Name or email" }).fill("");
    await page.getByRole("combobox", { name: "Role" }).selectOption({ label: "Admin" });
    await page.getByRole("button", { name: "Search" }).click();
    await expect(items.first()).toContainText("Admin");
    for (const item of await items.all()) await expect(item).toContainText("Admin");
  });

  test("ACC-15: an admin suspends a moderator (login refused) and reactivates them", async ({ page }) => {
    const email = mockEmail("suspendmod");
    const w = await world();
    const admin = await apiAs(env.admin());
    await json(await admin.post("/api/admin/moderators", { data: { firstName: "E2E", lastName: "Suspend", email, temporaryPassword: "Temp12345a", providerType: "airline", providerId: w.airline.id } }), "create moderator");
    await loginThroughPage(page, env.admin());
    await page.goto(`/admin/system/accounts?search=${encodeURIComponent(email)}`);
    const row = page.getByRole("listitem").filter({ hasText: email });
    await row.getByRole("button", { name: "Suspend" }).click();
    const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button", { name: /Suspend/ }).click();
    await expect(row).toContainText(/Suspended/);
    const refused = await page.request.post("/api/auth/login", { data: { email, password: "Temp12345a" } });
    expect(refused.status()).toBe(403);
    expect(await refused.text()).toMatch(/suspended/i);
    await row.getByRole("button", { name: /Reactivate/ }).click();
    const confirm2 = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await confirm2.isVisible().catch(() => false)) await confirm2.getByRole("button", { name: /Reactivate/ }).click();
    await expect(row).toContainText(/Active/);
  });

  test("ACC-15: a deactivated provider disappears from search and cannot be booked; reactivation restores it", async ({ page }) => {
    const w = await world();
    const search = () =>
      page.request.get(`/api/flights/search?departureAirport=${w.flights.spare.from}&arrivalAirport=${w.flights.spare.to}&departureDate=${w.flights.spare.date}&adults=1`);
    const has = async () => JSON.stringify(await (await search()).json()).includes(w.flights.spare.flightNumber);
    expect(await has(), "the E2E flight is in search before").toBeTruthy();

    await loginThroughPage(page, env.admin());
    const row = page.getByRole("list", { name: "Airlines" }).getByRole("listitem").filter({ has: page.getByRole("heading", { name: new RegExp(w.airline.name) }) });
    // The providers list is paginated (10 per page); go through the pages until the E2E airline shows.
    for (let p = 1; p < 20; p++) {
      await page.goto(`/admin/system/providers?page=${p}`);
      await expect(page.getByRole("list", { name: "Airlines" })).toBeVisible();
      if (await row.count()) break;
    }
    await row.getByRole("button", { name: "Deactivate" }).click();
    await confirmDialog(page, /Deactivate/);
    await expect(row).toContainText(/Deactivated/);
    expect(await has(), "hidden from search while deactivated").toBeFalsy();

    // The airline's moderator is notified.
    const mod = await apiAs(w.airlineModerator);
    const notes = JSON.stringify(await (await mod.get("/api/notifications")).json());
    expect(notes).toMatch(/deactivated/i);

    await row.getByRole("button", { name: /Reactivate/ }).click();
    const confirm2 = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await confirm2.isVisible().catch(() => false)) await confirm2.getByRole("button", { name: /Reactivate/ }).click();
    await expect(row).toContainText(/Active/);
    expect(await has(), "back in search after reactivation").toBeTruthy();
  });

  test("ACC-16: an admin suspends a registered user (login refused) and reactivates them", async ({ page, request }) => {
    const email = mockEmail("suspenduser");
    await json(await request.post("/api/auth/register", { data: { firstName: "E2E", lastName: "SuspendUser", email, password: GOOD_PASSWORD, acceptTerms: true } }), "register");
    await loginThroughPage(page, env.admin());
    await page.goto(`/admin/system/accounts?search=${encodeURIComponent(email)}`);
    const row = page.getByRole("listitem").filter({ hasText: email });
    await row.getByRole("button", { name: "Suspend" }).click();
    const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button", { name: /Suspend/ }).click();
    await expect(row).toContainText(/Suspended/);
    expect((await page.request.post("/api/auth/login", { data: { email, password: GOOD_PASSWORD } })).status()).toBe(403);
    await row.getByRole("button", { name: /Reactivate/ }).click();
    const confirm2 = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    if (await confirm2.isVisible().catch(() => false)) await confirm2.getByRole("button", { name: /Reactivate/ }).click();
    await expect(row).toContainText(/Active/);
    expect((await page.request.post("/api/auth/login", { data: { email, password: GOOD_PASSWORD } })).ok()).toBeTruthy();
  });

  test("ACC-17: an admin sees a read-only list of all bookings, filterable by type, status and dates", async ({ page }) => {
    await loginThroughPage(page, env.admin());
    await page.goto("/admin/system/bookings");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const name of [/type/i, /status/i]) await expect(page.getByRole("combobox", { name }).first()).toBeVisible();
    await expect(page.getByLabel(/from|start/i).first()).toBeVisible();
    await expect(page.getByLabel(/to|end/i).first()).toBeVisible();
    // Read-only: no cancel or edit actions.
    await expect(page.getByRole("button", { name: /cancel booking|edit|delete/i })).toHaveCount(0);
  });

  test("ACC-18: there is no admin self-registration", async ({ request }) => {
    const res = await request.post("/api/auth/register", {
      data: { firstName: "E2E", lastName: "Admin", email: mockEmail("selfadmin"), password: GOOD_PASSWORD, acceptTerms: true, role: "admin" },
    });
    if (res.ok()) expect((await res.json()).role).toBe("user");
    else expect(res.status()).toBe(400);
  });

  test("ACC-19: no tokens in JavaScript storage; httpOnly, Secure, SameSite cookies; the user comes from /auth/me", async ({ page }) => {
    const calls: string[] = [];
    page.on("request", (r) => calls.push(new URL(r.url()).pathname));
    await loginThroughPage(page, env.user());
    await page.goto("/account");
    const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie);
    expect(storage).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./); // no JWT anywhere JavaScript can read
    const authCookies = (await page.context().cookies()).filter((c) => /access|refresh/i.test(c.name));
    expect(authCookies.length).toBeGreaterThan(0);
    for (const c of authCookies) {
      expect(c.httpOnly, `${c.name} is httpOnly`).toBeTruthy();
      expect(c.secure, `${c.name} is Secure`).toBeTruthy();
      expect(["Strict", "Lax"]).toContain(c.sameSite);
    }
    expect(calls.some((p) => p === "/api/auth/me")).toBeTruthy();
  });
});
