// Checks the test accounts in e2e/.env before the requirement tests run.
import { expect, test } from "@playwright/test";

import { loginThroughPage } from "../support/auth";
import { env } from "../support/env";

test.describe("setup: test accounts", () => {
  test("the site is up and the backend answers", async ({ request }) => {
    const response = await request.get("/api/airports");
    expect(response.ok()).toBeTruthy();
  });

  for (const [name, account, home] of [
    ["user", env.user, /\/$/],
    ["other user", env.otherUser, /\/$/],
    ["admin", env.admin, /\/admin\/system/],
  ] as const) {
    test(`the ${name} account can log in`, async ({ page }) => {
      await loginThroughPage(page, account());
      await expect(page).toHaveURL(home);
    });
  }
});
