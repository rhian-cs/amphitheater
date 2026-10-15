import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import type { JoinIdentity } from "../src/routes/wsJoin.js";
import {
  identityHeadersFor,
  resolveJoinName,
} from "../src/routes/wsJoin.js";

/**
 * Unit tests for the join handshake's pure seams (the ws split): the
 * wire tests in ws.test.ts prove the whole flow end to end — these
 * pin the decision table directly, including the branch no wire test
 * reaches (a resolved identity whose name fits no wire rule).
 */

const LOG = { info: vi.fn() } as unknown as FastifyBaseLogger;

const DEPS = {
  roomId: "r1",
  cookie: undefined,
  resolveJoinIdentity: async (): Promise<JoinIdentity | null> => null,
  log: LOG,
};

describe("identityHeadersFor (which road to an account join)", () => {
  it("prefers the join-frame token — the desktop road", () => {
    expect(identityHeadersFor({ token: "tok-1" }, "session=x")).toEqual({
      authorization: "Bearer tok-1",
    });
  });

  it("falls back to the upgrade cookie — the browser road", () => {
    expect(identityHeadersFor({}, "session=x")).toEqual({ cookie: "session=x" });
    expect(identityHeadersFor({ token: undefined }, "session=x")).toEqual({
      cookie: "session=x",
    });
  });

  it("null = no credential offered = visitor", () => {
    expect(identityHeadersFor({}, undefined)).toBeNull();
  });
});

describe("resolveJoinName (what the joiner is called)", () => {
  it("no credential → visitor under the client-sent name", async () => {
    await expect(
      resolveJoinName({ displayName: "amber-otter" }, DEPS),
    ).resolves.toEqual({ displayName: "amber-otter", isVisitor: true });
  });

  it("a resolved identity stamps the account name, badge-less", async () => {
    await expect(
      resolveJoinName(
        { token: "tok-1", displayName: "impostor" },
        {
          ...DEPS,
          resolveJoinIdentity: async () => ({
            name: "Root",
            username: "root",
          }),
        },
      ),
    ).resolves.toEqual({ displayName: "Root", isVisitor: false });
  });

  it("a name that fits no wire rule keeps the client-sent name — still an account join", async () => {
    // 41-char name + 40-char username: neither passes
    // isValidDisplayName. The join stays verified (unbadged); the
    // guest-identity name the client sent — already wire-validated by
    // the parser — is what fits the wire.
    const unwireable: JoinIdentity = {
      name: "r".repeat(41),
      username: "a".repeat(40),
    };

    await expect(
      resolveJoinName(
        { token: "tok-1", displayName: "amber-otter" },
        { ...DEPS, resolveJoinIdentity: async () => unwireable },
      ),
    ).resolves.toEqual({ displayName: "amber-otter", isVisitor: false });
  });

  it("an unresolvable credential degrades to a visitor join, logged", async () => {
    const log = { info: vi.fn() } as unknown as FastifyBaseLogger;

    await expect(
      resolveJoinName(
        { token: "stale", displayName: "amber-otter" },
        {
          roomId: "r1",
          cookie: undefined,
          resolveJoinIdentity: async () => null,
          log,
        },
      ),
    ).resolves.toEqual({ displayName: "amber-otter", isVisitor: true });

    expect(log.info).toHaveBeenCalledWith(
      { roomId: "r1" },
      expect.stringContaining("joining as visitor"),
    );
  });
});
