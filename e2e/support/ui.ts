// Small helpers shared by the requirement tests.
import { expect, type Page } from "@playwright/test";

/** A form field by its visible label, ignoring a "(required)" or "*" suffix. */
export const field = (page: Page, label: string) => page.getByLabel(new RegExp(`^${escape(label)}( \\(required\\)| \\*)?$`));

export const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Fresh mock email for accounts a test creates itself. */
export const mockEmail = (what: string) => `e2e.${what}.${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@example.com`;

/** The field's own error message (GEN-02): the field is marked invalid and a message is shown. */
export async function expectFieldError(page: Page, label: string, message?: RegExp) {
  const input = field(page, label);
  await expect(input).toHaveAttribute("aria-invalid", "true");
  if (message) {
    const id = await input.getAttribute("aria-describedby");
    const described = id ? page.locator(id.split(" ").map((x) => `[id="${x}"]`).join(",")) : page.locator("body");
    await expect(described.filter({ hasText: message }).first()).toBeVisible();
  }
}

/** A room's checkbox in the "Free rooms" list, going through its pages (10 rooms per page, GEN-05). Missing: count 0. */
export async function findFreeRoom(page: Page, roomNumber: string) {
  const list = page.getByRole("list", { name: "Free rooms" });
  await expect(list).toBeVisible();
  const box = list.getByRole("checkbox", { name: new RegExp(`room ${escape(roomNumber)}$`) });
  for (let i = 0; i < 20 && !(await box.count()); i++) {
    const next = page.getByRole("navigation", { name: "Room pages" }).getByRole("button", { name: "Next page" });
    if (!(await next.count()) || (await next.isDisabled())) break;
    await next.click();
    await page.waitForTimeout(800);
  }
  return box;
}

/** The page's own alert message (Next.js also renders an empty route announcer with role="alert"). */
export const alertMessage = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)').first();

/** Confirms a GEN-03 confirmation dialog if one is open. */
export async function confirmDialog(page: Page, button: RegExp) {
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: button }).click();
}
