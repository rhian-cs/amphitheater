import { expect, test, type Page } from "@playwright/test";

/**
 * The roster lives behind its header button since D4 — open the
 * panel and hand back the dialog locator.
 */
async function openRoster(page: Page) {
  // Ensure-open, never toggle: a stray open panel must not turn the
  // "open" click into a close (Playwright would poll the detached
  // node's frozen text — a maddening stale-read).
  const button = page.getByRole("button", { name: "In the room" });

  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.click();

  return page.getByRole("dialog", { name: "In the room" });
}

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

  // A second, anonymous person. Explicit empty storage state: the
  // project's use.storageState (admin.json) ALSO applies to manual
  // browser.newContext() calls — without this, the "guest" secretly
  // arrives signed in as the admin, sharing its localStorage (found
  // when D1 made the rename pencil visitor-only).
  const guest = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const guestPage = await guest.newPage();

  await guestPage.goto(roomUrl);

  // Presence reads off the roster buttons' live counts…
  await expect(page.getByRole("button", { name: "In the room" })).toContainText(
    "2",
  );
  await expect(
    guestPage.getByRole("button", { name: "In the room" }),
  ).toContainText("2");

  // …and the panels confirm who, once opened. An account joins
  // under its authed name — never the guest identity it may also
  // have lying around in localStorage.
  const rosterA = await openRoster(page);
  const rosterB = await openRoster(guestPage);

  await expect(
    rosterA.getByRole("listitem").filter({ hasText: "(you)" }),
  ).toContainText("E2E Admin");
  await expect(
    rosterB.getByRole("listitem").filter({ hasText: "E2E Admin" }),
  ).toHaveCount(1);

  // Rename is a visitor move now (the navbar pencil; accounts carry
  // their username) — and it fans out to both pages.
  await guestPage.getByRole("button", { name: "Rename yourself" }).click();
  await guestPage.getByLabel("Display name").fill("e2e-renamed");
  await guestPage.getByLabel("Display name").press("Enter");

  await expect(rosterA).toContainText("e2e-renamed");
  // The pencil click outside the panel closed it (light dismiss) —
  // reopen for the (you) side of the fanout. The self row carries
  // the visitor tag (audit L3) — and the account's name in the same
  // panel is badge-less: server-stamped, not just claimed.
  const guestRoster = await openRoster(guestPage);

  await expect(guestRoster).toContainText("e2e-renamed (visitor) (you)");
  await expect(guestRoster).toContainText("E2E Admin");
  await expect(guestRoster.getByRole("listitem")).toHaveCount(2);

  // A parting shrinks the roster — and with close-code honesty
  // (ROOM4b) it shrinks AT once: the browser's tab close carries
  // 1001, the server reads a deliberate leave, and no grace ghost
  // row outlives the guest. (Broken links are the ones that wait —
  // see the grace suites in ws.test.ts.)
  await guest.close();

  await expect(page.getByRole("button", { name: "In the room" })).toContainText(
    "1",
  );
});

/**
 * ROOM6: an offline blip is an outage, not a leave. Playwright's
 * setOffline is the honest rig here (DevTools' toggle often spares
 * same-host sockets): the guest's link dies, both sides show it —
 * the guest under the reconnect banner, the admin's roster with the
 * connection-lost marker — and when the link returns the SAME seat
 * is resumed. No rejoin, no duplicate row: grace held it (ROOM3).
 */
test("an offline blip shows on both sides and resumes the same seat", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  const guestCtx = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const guest = await guestCtx.newPage();

  await guest.goto(page.url());

  await expect(page.getByRole("button", { name: "In the room" })).toContainText(
    "2",
  );

  const roster = await openRoster(page);

  // The blip.
  await guestCtx.setOffline(true);

  await expect(
    guest.getByRole("status").filter({ hasText: "Lost the connection" }),
  ).toBeVisible({ timeout: 15_000 });

  // The admin's side learns of it via the server's heartbeat (≤8 s
  // of silence marks the seat) — the row stays, marked.
  await expect(
    roster.getByRole("img", { name: "Connection lost" }),
  ).toBeVisible({ timeout: 15_000 });

  // The link returns. The guest resumes the held seat: banner gone,
  // marker gone, still exactly two people.
  await guestCtx.setOffline(false);

  await expect(
    guest.getByRole("status").filter({ hasText: "Lost the connection" }),
  ).toBeHidden({ timeout: 20_000 });
  await expect(roster.getByRole("img", { name: "Connection lost" })).toBeHidden(
    { timeout: 15_000 },
  );
  await expect(page.getByRole("button", { name: "In the room" })).toContainText(
    "2",
  );

  await guestCtx.close();
});

test("a malformed room link gets the friendly bad-id page", async ({
  page,
}) => {
  await page.goto("/r/not-a-room-id");

  await expect(page.getByText("16 characters")).toBeVisible();
});

/**
 * The D2 join row, end to end: the guest never opens the deep link —
 * they paste the invite URL into the landing box and Join navigates
 * them into the same room.
 */
test("a guest joins from the landing with a pasted invite link", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  const guest = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const guestPage = await guest.newPage();

  await guestPage.goto("/");
  await guestPage.getByLabel("Room link or id").fill(page.url()); // the invite, exactly as shared
  await guestPage.getByRole("button", { name: "Join" }).click();
  await guestPage.waitForURL(/\/r\/[0-9a-f]{16}$/);

  await expect(
    guestPage.getByRole("button", { name: "In the room" }),
  ).toContainText("2");
  await expect(page.getByRole("button", { name: "In the room" })).toContainText(
    "2",
  );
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
  await page.getByRole("button", { name: "Start sharing" }).click();

  // Back to idle, quietly: the share action returns, no error shown.
  await expect(
    page.getByRole("button", { name: "Share your screen" }),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);

  // The room survived.
  await expect(page.getByRole("button", { name: "In the room" })).toContainText(
    "1",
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
  await page.getByRole("button", { name: "Start sharing" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Screen capture didn't start",
  );

  // The room survived: roster still shows, and a retry is offered.
  await expect(page.getByRole("button", { name: "In the room" })).toContainText(
    "1",
  );
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

/**
 * The full media pipeline against the served build: a synthetic screen
 * capture (a painting canvas, injected because headless Chromium has
 * no picker) goes through the REAL mediasoup handshake — ICE, DTLS,
 * SRTP, the server's worker — and a second page watches it arrive as
 * a live tile via the welcome snapshot. This is the one test where
 * media genuinely flows end to end.
 */
test("a shared screen arrives as a live tile on another page", async ({
  page,
  browser,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getDisplayMedia: () => {
          // A synthetic "screen": a canvas that keeps painting.
          // captureStream(fps) only captures on paint, and the canvas
          // must stay referenced or it gets collected — both matter.
          const canvas = document.createElement("canvas");
          canvas.width = 640;
          canvas.height = 360;
          (window as unknown as Record<string, unknown>).__keep = canvas;

          const ctx = canvas.getContext("2d");

          if (ctx) {
            ctx.fillStyle = "#3366aa";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            setInterval(() => {
              ctx.fillStyle = Math.random() < 0.5 ? "#3366aa" : "#aa6633";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
            }, 100);
          }

          return Promise.resolve(canvas.captureStream(10));
        },
      },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  const roomUrl = page.url();

  // The quality picker rides the share flow too (the injected
  // capture ignores the constraints). A non-default pick proves the
  // select is live end to end. It lives in the pre-share dialog now:
  // Share opens it, the pick rides, Start sharing confirms.
  await page.getByRole("button", { name: "Share your screen" }).click();
  await page.getByRole("combobox", { name: "Quality" }).selectOption("720p60");
  await page.getByRole("button", { name: "Start sharing" }).click();
  // The button flipping to Stop sharing IS the sharing state now.
  await expect(
    page.getByRole("button", { name: "Stop sharing" }),
  ).toBeVisible();

  // A fresh context joins AFTER the share started — the late-join
  // snapshot is the path under test.
  const viewer = await browser.newContext();
  const viewerPage = await viewer.newPage();
  await viewerPage.goto(roomUrl);

  const tile = viewerPage
    .getByRole("list", { name: "Live screen shares" })
    .locator("video");

  await expect(tile).toBeVisible({ timeout: 20_000 });

  // Not just attached — actually receiving: media frames have arrived
  // once the element reaches HAVE_METADATA.
  await expect
    .poll(
      async () =>
        tile.evaluate((video) => (video as HTMLVideoElement).readyState),
      { timeout: 20_000 },
    )
    .toBeGreaterThanOrEqual(1);

  // The stats panel reads the share's declared target off the wire:
  // 720p60 was picked before sharing, so the fps cell carries "/ 60"
  // beside whatever actually arrives. Hover first — the tile's
  // controls ride its hover scrim.
  await tile.hover();
  await viewerPage.getByRole("button", { name: "Stream stats" }).click();
  await expect(viewerPage.getByText("/ 60")).toBeVisible({
    timeout: 10_000,
  });

  // Stopping the share removes the tile.
  await page.getByRole("button", { name: "Stop sharing" }).click();
  await expect(tile).toHaveCount(0, { timeout: 10_000 });

  await viewer.close();
});
