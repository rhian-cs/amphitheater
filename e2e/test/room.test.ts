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

/** The ~360 px viewport (AGENTS rule 10): the page must not scroll
 * sideways, and the header's share button must sit inside the
 * viewport — whatever its state. Measured, never assumed. */
async function expectFitsNarrow(page: Page, buttonName: string) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

  expect(overflow).toBeLessThanOrEqual(0);

  const box = await page
    .getByRole("button", { name: buttonName })
    .boundingBox();

  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
}

/** The dialog's confirm — scoped to the dialog, because the header's
 *  button shares its name once the dialog is open (the webcam series,
 *  D2: the header reads Start sharing idle and live alike). */
async function confirmShare(page: Page): Promise<void> {
  await page
    .getByRole("dialog", { name: "Start sharing" })
    .getByRole("button", { name: "Start sharing" })
    .click();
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

  await page.getByRole("button", { name: "Start sharing" }).click();
  await confirmShare(page);

  // Back to idle, quietly: the share action returns, no error shown.
  await expect(
    page.getByRole("button", { name: "Start sharing" }),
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

  await page.getByRole("button", { name: "Start sharing" }).click();
  await confirmShare(page);

  await expect(page.getByRole("alert")).toContainText("Capture didn't start");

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
  await page.getByRole("button", { name: "Start sharing" }).click();
  await page.getByRole("combobox", { name: "Quality" }).selectOption("720p60");
  await confirmShare(page);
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
    .getByRole("list", { name: "Live streams" })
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

/**
 * CHAT5: the room chat across the served build — two pages and a
 * phone. A guest types while the admin's chat is closed: the admin's
 * toggle grows a badge and its name carries the exact count; opening
 * it shows the row — the guest's name with the visitor tag, the text
 * below — and the badge is gone. The admin's reply reaches the
 * guest's open panel under the account's name. A phone context gets
 * the sheet, not the dock: ~90% of the viewport, closed by its X and
 * by a tap on the backdrop.
 */
test("a chat message badges a closed chat, the reply lands, and a phone gets the sheet", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);
  const roomUrl = page.url();

  const guestContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
  });
  const guestPage = await guestContext.newPage();
  await guestPage.goto(roomUrl);
  await expect(page.getByRole("button", { name: "In the room" })).toContainText(
    "2",
  );

  // The guest opens the chat — the toggle beside the roster — and
  // types. Enter sends; the echo is the ack, and the row is the
  // guest's own: the visitor tag and "(you)".
  await guestPage.getByRole("button", { name: "Chat", exact: true }).click();
  const guestBox = guestPage.getByRole("textbox", { name: "Write a message…" });
  await guestBox.fill("can everyone see this?");
  await guestBox.press("Enter");
  const guestChat = guestPage.getByRole("log", { name: "Room chat" });
  await expect(guestChat).toContainText("can everyone see this?");
  await expect(
    guestChat.getByRole("listitem").filter({ hasText: "(visitor) (you)" }),
  ).toHaveCount(1);

  // The admin's chat is closed: the toggle is still collapsed, its
  // name says "1 unread", and the badge shows the digit.
  const adminToggle = page.getByRole("button", { name: "Chat — 1 unread" });
  await expect(adminToggle).toHaveAttribute("aria-expanded", "false");
  await expect(adminToggle.getByText("1", { exact: true })).toBeVisible();

  // Opening it mounts the dock beside the stage — no dialog, no X —
  // with the row, and the badge is spent: the name is plain "Chat".
  await adminToggle.click();
  const dock = page.getByRole("complementary", { name: "Room chat" });
  await expect(dock).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Room chat" })).toHaveCount(0);
  await expect(dock.getByRole("log", { name: "Room chat" })).toContainText(
    "can everyone see this?",
  );
  await expect(
    dock.getByRole("listitem").filter({ hasText: "(visitor)" }),
  ).toHaveCount(1);
  const adminTogglePlain = page.getByRole("button", {
    name: "Chat",
    exact: true,
  });
  await expect(adminTogglePlain).toHaveAttribute("aria-expanded", "true");
  await expect(adminTogglePlain.getByText("1", { exact: true })).toHaveCount(0);

  // The admin replies; the guest's open panel gets the row under the
  // account's name, without a visitor tag.
  const adminBox = page.getByRole("textbox", { name: "Write a message…" });
  await adminBox.fill("loud and clear");
  await adminBox.press("Enter");
  await expect(guestChat).toContainText("loud and clear");
  await expect(
    guestChat.getByRole("listitem").filter({ hasText: "E2E Admin" }),
  ).toHaveCount(1);
  await expect(
    guestChat.getByRole("listitem").filter({ hasText: "(visitor)" }),
  ).toHaveCount(1);

  // A phone joins the same room. Its log starts empty — chat is
  // ephemeral and never replayed to a late joiner — so the toggle is
  // plain until someone speaks.
  const phoneContext = await browser.newContext({
    viewport: { width: 360, height: 740 },
    storageState: { cookies: [], origins: [] },
  });
  const phone = await phoneContext.newPage();
  await phone.goto(roomUrl);
  await expect(phone.getByRole("button", { name: "In the room" })).toContainText(
    "3",
  );

  // On a phone the shell is the sheet: a modal dialog covering 90%
  // of the viewport (324 × 666 at 360 × 740), never the dock.
  await phone.getByRole("button", { name: "Chat", exact: true }).click();
  const sheet = phone.getByRole("dialog", { name: "Room chat" });
  await expect(sheet).toBeVisible();
  await expect(
    phone.getByRole("complementary", { name: "Room chat" }),
  ).toHaveCount(0);
  const box = await sheet.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs(box!.width - 324)).toBeLessThanOrEqual(2);
  expect(Math.abs(box!.height - 666)).toBeLessThanOrEqual(2);

  // A message while the sheet is open lands in it, live.
  await adminBox.fill("for the phone too");
  await adminBox.press("Enter");
  await expect(sheet.getByRole("log", { name: "Room chat" })).toContainText(
    "for the phone too",
  );

  // The X closes it. A message while it is shut badges the toggle —
  // the name says "1 unread" — and reopening shows it; opening saw
  // them, so the name is plain again, and a tap on the backdrop
  // (outside the dialog's margins) closes it a second time.
  await sheet.getByRole("button", { name: "Close chat" }).click();
  await expect(sheet).toHaveCount(0);
  await adminBox.fill("while the phone was shut");
  await adminBox.press("Enter");
  await phone.getByRole("button", { name: "Chat — 1 unread" }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("log", { name: "Room chat" })).toContainText(
    "while the phone was shut",
  );
  await expect(
    phone.getByRole("button", { name: "Chat", exact: true }),
  ).toHaveAttribute("aria-expanded", "true");
  await phone.mouse.click(5, 5);
  await expect(sheet).toHaveCount(0);

  await phoneContext.close();
  await guestContext.close();
});

/**
 * CHAT6: the dock's splitter in a real browser — jsdom has no layout,
 * so only here does the dock actually get wider. A drag on the edge
 * (pointer capture: the pointer may leave the strip) moves the edge
 * left to widen and right to narrow; ArrowLeft / ArrowRight do the
 * same by keyboard, 16 px at a time; a drag past 45% of the viewport
 * stops there, and the splitter tells a screen reader the same
 * numbers it shows.
 */
test("the chat dock widens by its splitter — a drag, or the arrow keys", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);
  await page.getByRole("button", { name: "Chat", exact: true }).click();

  const dock = page.getByRole("complementary", { name: "Room chat" });
  const splitter = page.getByRole("separator", { name: "Resize chat" });
  await expect(dock).toBeVisible();

  const width = async () => {
    const box = await dock.boundingBox();
    expect(box).not.toBeNull();
    return box!.width;
  };
  /** Drag the splitter by `dx` (negative = left = wider). */
  const drag = async (dx: number) => {
    const edge = (await splitter.boundingBox())!;
    const y = edge.y + edge.height / 2;

    await page.mouse.move(edge.x + edge.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(edge.x + edge.width / 2 + dx, y, { steps: 8 });
    await page.mouse.up();
  };

  // The default is Tailwind's w-80.
  await expect.poll(width).toBe(320);

  // 160 px to the left: wider by 160. Then 80 px back to the right.
  await drag(-160);
  await expect.poll(width).toBe(480);
  await drag(80);
  await expect.poll(width).toBe(400);

  // The keyboard: ArrowLeft widens by the step, ArrowRight narrows.
  await splitter.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(width).toBe(416);
  await page.keyboard.press("ArrowRight");
  await expect.poll(width).toBe(400);

  // Swept far past 45% of the 1280 px viewport, it stops at 576 — the
  // stage keeps the majority — and the splitter says so.
  await drag(-1200);
  await expect.poll(width).toBe(576);
  await expect(splitter).toHaveAttribute("aria-valuenow", "576");
  await expect(splitter).toHaveAttribute("aria-valuemax", "576");
  await expect(splitter).toHaveAttribute("aria-valuemin", "240");
});

/** A synthetic "screen" per getDisplayMedia call: a canvas that keeps
 * painting, kept referenced so it isn't collected. */
function injectCanvasCapture(): void {
  Object.defineProperty(navigator, "mediaDevices", {
    value: {
      getDisplayMedia: () => {
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 360;

        const kept = (window as unknown as Record<string, unknown>).__keep as
          HTMLElement[] | undefined;

        (window as unknown as Record<string, unknown>).__keep = [
          ...(kept ?? []),
          canvas,
        ];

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
}

/** One pre-share dialog round trip: open from the header, confirm. */
async function startOneShare(page: Page) {
  await page.getByRole("button", { name: "Start sharing" }).click();
  await confirmShare(page);
}

/** A viewer's tiles: the videos in the live-shares list, with their
 * readyState — media frames have arrived once it reaches
 * HAVE_METADATA (1). */
const tileReadyStates = (page: Page) =>
  page
    .getByRole("list", { name: "Live streams" })
    .locator("video")
    .evaluateAll((videos) =>
      videos.map((video) => (video as HTMLVideoElement).readyState),
    );

/**
 * v7: one sharer, several streams (MS3b). Every start is its own
 * pre-share dialog; the header never says Stop — each own tile does.
 * Stopping one leaves the other, on both sides. The sharer's page
 * runs at the ~360 px viewport throughout (rule 10).
 */
test("two shares from one page arrive as two tiles; stopping one leaves one", async ({
  page,
  browser,
}) => {
  await page.addInitScript(injectCanvasCapture);
  await page.setViewportSize({ width: 360, height: 740 });

  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  const roomUrl = page.url();

  // Stream one: the header still reads Start sharing (D2), and the
  // Stop is on the tile — plain names while there's one.
  await startOneShare(page);
  await expect(
    page.getByRole("button", { name: "Start sharing" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Stop sharing" }),
  ).toBeVisible();
  await expect(page.getByText("Your Stream")).toBeVisible();
  await expectFitsNarrow(page, "Start sharing");

  // Stream two: the dialog opens afresh, and both tiles take an
  // ordinal so they read apart.
  await startOneShare(page);
  await expect(page.getByText("Your Stream · 1")).toBeVisible();
  await expect(page.getByText("Your Stream · 2")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Stop sharing stream 2" }),
  ).toBeVisible();
  await expectFitsNarrow(page, "Start sharing");

  // A viewer sees two tiles, both receiving.
  const viewer = await browser.newContext();
  const viewerPage = await viewer.newPage();
  await viewerPage.goto(roomUrl);
  const tiles = viewerPage
    .getByRole("list", { name: "Live streams" })
    .locator("video");

  await expect(tiles).toHaveCount(2, { timeout: 20_000 });
  await expect
    .poll(
      async () => (await tileReadyStates(viewerPage)).every((s) => s >= 1),
      {
        timeout: 20_000,
      },
    )
    .toBe(true);

  // Stopping stream two from ITS tile: the viewer keeps one, and the
  // sharer's remaining tile drops the ordinal.
  await page.getByRole("button", { name: "Stop sharing stream 2" }).click();

  await expect(tiles).toHaveCount(1, { timeout: 10_000 });
  await expect(page.getByText("Your Stream")).toBeVisible();
  await expect(page.getByText("Your Stream · 1")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Start sharing" }),
  ).toBeVisible();

  // The last one goes the same way: back to the first state.
  await page.getByRole("button", { name: "Stop sharing" }).click();

  await expect(tiles).toHaveCount(0, { timeout: 10_000 });
  await expect(
    page.getByRole("button", { name: "Start sharing" }),
  ).toBeVisible();

  await viewer.close();
});

/**
 * The cap: five live streams disable the header button with the
 * number-free limit copy, and a tile's Stop hands the slot back.
 */
test("at the cap the button is disabled with the limit copy; a Stop frees it", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.addInitScript(injectCanvasCapture);
  await page.setViewportSize({ width: 360, height: 740 });

  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  await startOneShare(page);

  for (let i = 0; i < 4; i++) {
    await expect(
      page.getByRole("button", { name: "Start sharing" }),
    ).toBeVisible();
    await startOneShare(page);
  }

  const limit = page.getByRole("button", { name: "Stream limit reached" });

  await expect(limit).toBeDisabled();
  expect(await limit.textContent()).not.toMatch(/\d/);
  await expect(page.getByText("Your Stream · 5")).toBeVisible();
  await expectFitsNarrow(page, "Stream limit reached");

  // No sixth dialog from the header.
  await limit.click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // One Stop frees the slot: the button is a start again.
  await page.getByRole("button", { name: "Stop sharing stream 3" }).click();
  await expect(
    page.getByRole("button", { name: "Start sharing" }),
  ).toBeVisible();
  await expect(page.getByText("Your Stream · 4")).toBeVisible();
  await expect(page.getByText("Your Stream · 5")).toHaveCount(0);
});

/**
 * The webcam path across the served build (WC3): the dialog opens
 * WITHOUT asking for the camera, the webcam tab's click is the one
 * request — video only, asserted off the call's own constraints — the
 * preview shows, Start sharing hands the SAME stream to the pipeline
 * as "Your Camera", and another page receives it as a live tile under
 * the source-neutral copy (D7). This Chromium has mediaDevices but no
 * device (getUserMedia refuses NotFoundError), so the real one is
 * replaced the way getDisplayMedia is: a canvas that keeps painting.
 * The sharer runs at the ~360 px viewport (rule 10): the two tabs and
 * the dialog are measured to fit.
 */
test("a webcam share arrives as a live tile on another page", async ({
  page,
  browser,
}) => {
  await page.addInitScript(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    // captureStream only captures on paint, and the canvas must stay
    // referenced or it gets collected — both matter.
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

    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: (constraints: unknown) => {
          // Recorded so the test can read what the app actually asked.
          (window as unknown as Record<string, unknown>).__gum = constraints;

          return Promise.resolve(canvas.captureStream(10));
        },
      },
      configurable: true,
    });
  });

  const askedSoFar = () =>
    page.evaluate(
      () =>
        (window as unknown as { __gum?: { audio?: unknown; video?: unknown } })
          .__gum,
    );

  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);
  const roomUrl = page.url();

  // Opening the dialog never asks for the camera — and the screen is
  // the tab it opens on.
  await page.getByRole("button", { name: "Start sharing" }).click();
  const dialog = page.getByRole("dialog", { name: "Start sharing" });

  await expect(
    dialog.getByRole("tab", { name: "Share your screen" }),
  ).toHaveAttribute("aria-selected", "true");
  expect(await askedSoFar()).toBeUndefined();

  // Rule 10, measured: no sideways scroll, the dialog inside the
  // viewport, the webcam tab in view.
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

  expect(overflow).toBeLessThanOrEqual(0);

  const box = await dialog.boundingBox();

  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  await expect(dialog.getByRole("tab", { name: "Share webcam" })).toBeVisible();

  // The tab's click IS the request — and it asks for video only.
  await dialog.getByRole("tab", { name: "Share webcam" }).click();
  await expect(dialog.getByLabel("Preview of your camera")).toBeVisible();

  const asked = await askedSoFar();

  expect(asked).toBeDefined();
  expect(asked!.audio).toBe(false);
  expect(typeof asked!.video).toBe("object");

  // Confirm hands the SAME stream over: an own "Your Camera" tile,
  // its Stop on it, and the header still a start.
  await confirmShare(page);
  await expect(page.getByText("Your Camera")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Stop sharing" }),
  ).toBeVisible();

  // A viewer sees a live stream and it is actually receiving.
  const viewer = await browser.newContext();
  const viewerPage = await viewer.newPage();

  await viewerPage.goto(roomUrl);

  const tile = viewerPage
    .getByRole("list", { name: "Live streams" })
    .locator("video");

  await expect(tile).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(
      async () =>
        tile.evaluate((video) => (video as HTMLVideoElement).readyState),
      { timeout: 20_000 },
    )
    .toBeGreaterThanOrEqual(1);

  // The camera is video only, so the viewer's tile carries no audio
  // pair — no mute, no slider — while the picture controls stay.
  const viewerTile = viewerPage.getByRole("list", { name: "Live streams" });

  await expect(
    viewerTile.getByRole("button", { name: "Mute" }),
  ).toHaveCount(0);
  await expect(viewerTile.getByRole("slider")).toHaveCount(0);
  await expect(viewerTile.getByRole("button", { name: "Pin" })).toHaveCount(1);

  // Stopping from the own tile removes it on both sides.
  await page.getByRole("button", { name: "Stop sharing" }).click();
  await expect(tile).toHaveCount(0, { timeout: 10_000 });

  await viewer.close();
});

/**
 * No camera to reach: getUserMedia refuses with NotFoundError, the one
 * a machine without a camera produces — INJECTED, because whether this
 * machine has a camera is not the test's business (it once relied on
 * headless Chromium finding no device; on 2026-12-26 a webcam was
 * plugged in for the checklist rows and Chromium could not open it —
 * NotReadableError, the failed line, correctly). The tab says so
 * honestly, Start sharing stays disabled, and the screen tab is one
 * click back. (A browser with no mediaDevices at all reads the
 * unsupported line instead — pinned in the unit tests.) Nothing is
 * stranded.
 */
test("no camera here: the webcam tab says so, and Start sharing waits", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: () =>
          Promise.reject(
            new DOMException("Requested device not found", "NotFoundError"),
          ),
      },
      configurable: true,
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  await page.getByRole("button", { name: "Start sharing" }).click();
  const dialog = page.getByRole("dialog", { name: "Start sharing" });

  await dialog.getByRole("tab", { name: "Share webcam" }).click();

  await expect(dialog.getByRole("status")).toContainText(
    "No camera was found on this device.",
  );
  await expect(
    dialog.getByRole("button", { name: "Start sharing" }),
  ).toBeDisabled();

  // Back to the screen: the picker is back and Start is enabled again.
  await dialog.getByRole("tab", { name: "Share your screen" }).click();
  await expect(dialog.getByRole("combobox", { name: "Quality" })).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Start sharing" }),
  ).toBeEnabled();
});

/**
 * A refused camera is the TAB's state (WC4): the denied line in the
 * panel, Start sharing waiting, no red header line, and Try again
 * asks again — the room never hears about it. The injected
 * getUserMedia counts its calls and refuses with NotAllowedError, the
 * one a Block in the browser's own prompt produces.
 */
test("a declined camera is the tab's state, not the room's", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;

    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: () => {
          w.__gumCalls = ((w.__gumCalls as number | undefined) ?? 0) + 1;

          return Promise.reject(
            new DOMException("Permission denied", "NotAllowedError"),
          );
        },
      },
      configurable: true,
    });
  });

  const calls = () =>
    page.evaluate(
      () => (window as unknown as { __gumCalls?: number }).__gumCalls ?? 0,
    );

  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  await page.getByRole("button", { name: "Start sharing" }).click();
  const dialog = page.getByRole("dialog", { name: "Start sharing" });

  // The screen tab asked nothing; the webcam tab asked once, and the
  // refusal is where it happened — in the tab.
  expect(await calls()).toBe(0);
  await dialog.getByRole("tab", { name: "Share webcam" }).click();

  await expect(dialog.getByRole("status")).toContainText(
    "Camera access was declined.",
  );
  await expect(
    dialog.getByRole("button", { name: "Start sharing" }),
  ).toBeDisabled();
  expect(await calls()).toBe(1);

  // Try again asks the browser again — and a second refusal lands in
  // the same place, not on the header.
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(dialog.getByRole("status")).toContainText(
    "Camera access was declined.",
  );
  expect(await calls()).toBe(2);

  // The room is untouched: Cancel closes, no alert anywhere, the
  // header a plain enabled start.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Start sharing" }),
  ).toBeEnabled();
});

/**
 * The camera is on exactly while the webcam tab shows (WC4): after a
 * live preview, Cancel stops the tracks — the light goes off — and so
 * does stepping back to the screen tab, and so does Escape. The track
 * is read straight off the stream the injected call handed over.
 */
test("cancel, Escape, and a step back to the screen all release the camera", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const w = window as unknown as Record<string, unknown>;
    w.__keep = canvas;

    const ctx = canvas.getContext("2d");

    if (ctx) {
      setInterval(() => {
        ctx.fillStyle = Math.random() < 0.5 ? "#3366aa" : "#aa6633";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }, 100);
    }

    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: () => {
          const stream = canvas.captureStream(10);
          w.__gumStream = stream;

          return Promise.resolve(stream);
        },
      },
      configurable: true,
    });
  });

  const trackState = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            __gumStream?: MediaStream;
          }
        ).__gumStream?.getTracks()[0]?.readyState,
    );

  await page.goto("/");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.waitForURL(/\/r\/[0-9a-f]{16}$/);

  const open = async () => {
    await page.getByRole("button", { name: "Start sharing" }).click();
    await page
      .getByRole("dialog", { name: "Start sharing" })
      .getByRole("tab", { name: "Share webcam" })
      .click();
    await expect(
      page
        .getByRole("dialog", { name: "Start sharing" })
        .getByLabel("Preview of your camera"),
    ).toBeVisible();
    await expect.poll(trackState).toBe("live");
  };

  // Cancel: the dialog goes and the track ends with it.
  await open();
  await page
    .getByRole("dialog", { name: "Start sharing" })
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(trackState).toBe("ended");

  // A step back to the screen tab: the preview goes and so does the
  // camera — the screen's own choices return, Start enabled as a screen.
  await open();
  await page
    .getByRole("dialog", { name: "Start sharing" })
    .getByRole("tab", { name: "Share your screen" })
    .click();
  await expect.poll(trackState).toBe("ended");
  await expect(
    page
      .getByRole("dialog", { name: "Start sharing" })
      .getByLabel("Preview of your camera"),
  ).toHaveCount(0);
  await expect(
    page
      .getByRole("dialog", { name: "Start sharing" })
      .getByRole("combobox", { name: "Quality" }),
  ).toBeVisible();

  // The dialog itself is still open on that tab — a step back is a
  // switch, not a close — so close it before the last round.
  await page
    .getByRole("dialog", { name: "Start sharing" })
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Escape: the same release, no dialog left behind.
  await open();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(trackState).toBe("ended");
});
