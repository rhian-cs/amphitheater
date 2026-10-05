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

test("a malformed room link gets the friendly bad-id page", async ({
  page,
}) => {
  await page.goto("/r/not-a-room-id");

  await expect(page.getByText("16 characters")).toBeVisible();
});

/**
 * The cancelled-picker path, in a real browser: NotAllowedError from
 * getDisplayMedia (Cancel/Escape in the picker; injected here because
 * headless Chromium has no picker of its own) is quiet — no error
 * copy, and the connection lives on.
 */
test("a cancelled screen capture is swallowed and the room lives on", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getDisplayMedia: () =>
          Promise.reject(
            new DOMException("Permission denied", "NotAllowedError"),
          ),
      },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  await page.getByRole("button", { name: "Share your screen" }).click();

  // Back to idle, quietly: the share action returns, no error shown.
  await expect(
    page.getByRole("button", { name: "Share your screen" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);

  // The room survived.
  await expect(page.getByRole("region", { name: "In the room" })).toContainText(
    "(1)",
  );
});

/**
 * Headless Chromium ships no navigator.mediaDevices at all — the
 * capture can't even start, so the copy must say so, and the room
 * still lives on.
 */
test("a capture that cannot start shows honest copy, not a dead room", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  await page.getByRole("button", { name: "Share your screen" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Screen capture didn't start",
  );

  // The room survived: roster still shows, and a retry is offered.
  await expect(page.getByRole("region", { name: "In the room" })).toContainText(
    "(1)",
  );
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});
