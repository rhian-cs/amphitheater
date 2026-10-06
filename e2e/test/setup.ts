import { expect, test } from "@playwright/test";

/**
 * Runs first (fresh database): creates the instance's administrator
 * through the real setup screen, then saves the session for the main
 * project's tests via storageState.
 */
test("bootstrap the administrator", async ({ page }) => {
  await page.goto("/login");

  await expect(page.getByText("Set up Amphitheater")).toBeVisible();

  await page.getByLabel("Username").fill("e2e_admin");
  await page.getByLabel("Password").fill("e2e_admin_password");
  await page.getByRole("button", { name: "Create administrator account" }).click();

  await page.waitForURL("/");

  // First-user-is-admin, straight from the horse's mouth — the
  // navbar carries the identity now (the landing footer is gone).
  await expect(page.getByText("e2e_admin")).toBeVisible();

  await page.context().storageState({ path: ".auth/admin.json" });
});
