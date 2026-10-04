import { expect, test } from "@playwright/test";

/**
 * Guest flow e2e against the served build. Two browser contexts get
 * two separate localStorage stores — i.e. two independently minted
 * identities, exactly like two real people.
 */

test("two guests meet, rename, and part", async ({ browser }) => {
  const sharer = await browser.newContext();
  const pageA = await sharer.newPage();

  await pageA.goto("/");
  await pageA.getByRole("button", { name: "Create a room" }).click();
  await pageA.waitForURL(/\/r\/[0-9a-f]{16}$/);

  const roomUrl = pageA.url();

  // Deep link straight into a client-side route — exercises the SPA
  // fallback on a cold load, not just in-app navigation.
  const guest = await browser.newContext();
  const pageB = await guest.newPage();

  await pageB.goto(roomUrl);

  const rosterA = pageA.getByRole("region", { name: "In the room" });
  const rosterB = pageB.getByRole("region", { name: "In the room" });

  await expect(rosterA).toContainText("(2)");
  await expect(rosterB).toContainText("(2)");

  // Each page is "you" to itself, and a stranger to the other.
  await expect(rosterA.getByRole("listitem").filter({ hasText: "(you)" })).toHaveCount(1);
  await expect(rosterB.getByRole("listitem").filter({ hasText: "(you)" })).toHaveCount(1);

  // A renames; both pages see the server-confirmed name.
  await pageA.getByLabel("Display name").fill("e2e-renamed");
  await pageA.getByRole("button", { name: "Rename" }).click();

  await expect(rosterA).toContainText("e2e-renamed (you)");
  await expect(rosterB).toContainText("e2e-renamed");

  // B leaves; A's roster shrinks.
  await guest.close();

  await expect(rosterA).toContainText("(1)");
});

test("a malformed room link gets the friendly bad-id page", async ({ page }) => {
  await page.goto("/r/not-a-room-id");

  await expect(page.getByText("16 characters")).toBeVisible();
});
