import { expect, test } from "@playwright/test";

/**
 * The admin story (3c/3e) on a fresh instance: the first account is
 * the administrator; accounts it creates can sign in with the one-time
 * password but are plain users; the last admin is guarded.
 */
test("admin pane end to end", async ({ page, browser }) => {
  // Give the rooms table something to show.
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);
  const roomId = page.url().slice(-16);

  await page.goto("/admin");

  await expect(page.getByRole("region", { name: "Rooms" })).toContainText(roomId);

  // Phase 2: the same room appears in the network card's session
  // list — live, zero bytes (nobody has shared yet).
  const network = page.getByRole("region", { name: "Network" });

  await expect(network).toContainText(roomId, { timeout: 10_000 });
  await expect(network).toContainText("live");

  await expect(page.getByRole("region", { name: "Accounts" })).toContainText(
    "e2e_admin",
  );

  // Create an account; the one-time password shows exactly once.
  await page.getByLabel("Username").fill("e2e_newcomer");
  await page.getByRole("button", { name: "Create account" }).click();

  const handOff = page.getByRole("region", { name: "Account created" });

  await expect(handOff).toContainText("e2e_newcomer");

  const oneTimePassword = (await handOff.locator("dd.select-all").textContent()) ?? "";

  expect(oneTimePassword).toMatch(/^[A-Za-z0-9_-]{12}$/);

  // The hand-off opens the door for a brand-new person…
  const newcomer = await browser.newContext();
  const newcomerPage = await newcomer.newPage();

  await newcomerPage.goto("/login");
  await newcomerPage.getByLabel("Username").fill("e2e_newcomer");
  await newcomerPage.getByLabel("Password").fill(oneTimePassword);
  await newcomerPage.getByRole("button", { name: "Sign in" }).click();

  await newcomerPage.waitForURL("/");
  // The landing's signed-in footer is gone (D1) — the navbar carries
  // the identity now.
  await expect(newcomerPage.getByText("e2e_newcomer")).toBeVisible();

  // …who can mint rooms (3d: any account)…
  await newcomerPage.getByRole("button", { name: "Create a room" }).click();
  await newcomerPage.waitForURL(/\/r\/[0-9a-f]{16}$/);

  // …but is not an administrator.
  await newcomerPage.goto("/admin");
  await expect(
    newcomerPage.getByText("This page is for the server's administrator."),
  ).toBeVisible();

  await newcomer.close();

  // The last admin can neither be demoted nor deleted (3c guard) —
  // and the write is three deliberate steps deep: kebab, menu, confirm.
  const adminRow = page.getByRole("row", { name: /e2e_admin/ });

  await adminRow
    .getByRole("button", { name: "Account actions for e2e_admin" })
    .click();
  await page.getByRole("menuitem", { name: "Delete" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Delete e2e_admin?");

  await dialog.getByRole("button", { name: "Delete account" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "The last administrator can't be demoted or deleted.",
  );
});
