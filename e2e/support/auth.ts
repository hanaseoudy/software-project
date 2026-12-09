// Logging in through the real login page (ACC-04), or through the same /api/auth/login the page
// uses when a test only needs to be logged in. The frontend forwards /api/* to the backend, so the
// httpOnly cookies are set on the site itself and shared with the browser page.
import { expect, type APIRequestContext, type Page } from "@playwright/test";

import type { Account } from "./env";

export async function loginThroughPage(page: Page, account: Account): Promise<void> {
  await page.goto("/login");
  await page.getByLabel(/^Email/).fill(account.email);
  await page.getByLabel(/^Password/).fill(account.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).not.toHaveURL(/\/login(\?|$)/, { timeout: 90_000 });
}

/** Logs in through the API; the cookies go to the page's browser context. */
export async function loginThroughApi(request: APIRequestContext, account: Account): Promise<void> {
  const response = await request.post("/api/auth/login", { data: account });
  expect(response.status(), "login should succeed for the test account").toBeLessThan(300);
}

export async function logoutThroughApi(request: APIRequestContext): Promise<void> {
  await request.post("/api/auth/logout");
}
