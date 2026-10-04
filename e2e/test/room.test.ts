import { expect, test } from "@playwright/test";

/**
 * The sharing loop across the served build: an account mints the room
 * (3d), an anonymous guest deep-links in (SPA fallback + open join),
 * presence and rename fan out, and a parting shrinks the roster.
 */
test("an account creates, a guest joins, they see each other", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  const roomUrl = page.url();

  // Fresh context = fresh localStorage = a second, anonymous person.
  const guest = await browser.newContext();
  const guestPage = await guest.newPage();

  await guestPage.goto(roomUrl);

  const rosterA = page.getByRole("region", { name: "In the room" });
  const rosterB = guestPage.getByRole("region", { name: "In the room" });

  await expect(rosterA).toContainText("(2)");
  await expect(rosterB).toContainText("(2)");
  await expect(
    rosterA.getByRole("listitem").filter({ hasText: "(you)" }),
  ).toHaveCount(1);
  await expect(
    rosterB.getByRole("listitem").filter({ hasText: "(you)" }),
  ).toHaveCount(1);

  // Rename fans out to both pages.
  await page.getByLabel("Display name").fill("e2e-renamed");
  await page.getByRole("button", { name: "Rename" }).click();

  await expect(rosterA).toContainText("e2e-renamed (you)");
  await expect(rosterB).toContainText("e2e-renamed");

  // A parting shrinks the roster.
  await guest.close();

  await expect(rosterA).toContainText("(1)");
});

test("a malformed room link gets the friendly bad-id page", async ({ page }) => {
  await page.goto("/r/not-a-room-id");

  await expect(page.getByText("16 characters")).toBeVisible();
});
