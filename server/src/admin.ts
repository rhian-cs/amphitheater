import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { fromNodeHeaders } from "better-auth/node";
import { and, eq, ne } from "drizzle-orm";
import { syntheticEmail } from "@amphi/shared/names";
import type { Auth } from "./auth.js";
import type { Db } from "./db/connection.js";
import { user as userTable } from "./db/schema.js";
import type { RoomRegistry } from "./rooms.js";
import {
  type AdminRoomView,
  type AdminUserView,
  type CreateAccountResponse,
} from "@amphi/shared/admin";

/** Mirrors the username plugin's default charset (letters, digits, dot, underscore). */
const USERNAME_PATTERN = /^[a-zA-Z0-9_.]{3,30}$/;

/** Login-free hand-off strength: 12 url-safe chars. */
const ONE_TIME_PASSWORD_BYTES = 9;

/**
 * The admin pane's API (3e): read-mostly views of rooms and accounts,
 * plus the one write path that keeps closed registration usable —
 * admin-created accounts with a one-time password shown once.
 */
export function registerAdminApi(
  app: FastifyInstance,
  opts: { auth: Auth; db: Db; rooms: RoomRegistry },
): void {
  const { auth, db, rooms } = opts;

  /** Admin session behind this request, or null (401/403 candidate). */
  async function requireAdmin(request: FastifyRequest) {
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
    });

    if (!session || session.user.role !== "admin") {
      return null;
    }

    return session;
  }

  /** Admins other than `excludeUserId` — the last-admin guard's input. */
  async function otherAdminCount(excludeUserId: string): Promise<number> {
    const rows = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(and(eq(userTable.role, "admin"), ne(userTable.id, excludeUserId)));

    return rows.length;
  }

  app.get("/api/admin/rooms", async (request, reply) => {
    if (!(await requireAdmin(request))) {
      return reply.code(403).send({ error: "admins only" });
    }

    const views: AdminRoomView[] = rooms.listRooms();

    return { rooms: views };
  });

  app.get("/api/admin/users", async (request, reply) => {
    if (!(await requireAdmin(request))) {
      return reply.code(403).send({ error: "admins only" });
    }

    const rows = await db
      .select()
      .from(userTable)
      .orderBy(userTable.createdAt);

    const users: AdminUserView[] = rows.map((row) => ({
      id: row.id,
      username: row.username ?? "",
      role: row.role,
      createdAt: row.createdAt.getTime(),
      isBanned: row.banned ?? false,
    }));

    return { users };
  });

  app.post("/api/admin/users", async (request, reply) => {
    if (!(await requireAdmin(request))) {
      return reply.code(403).send({ error: "admins only" });
    }

    const { username } = (request.body ?? {}) as { username?: string };
    const trimmed = username?.trim();

    if (!trimmed || !USERNAME_PATTERN.test(trimmed)) {
      return reply.code(422).send({ error: "invalid username" });
    }

    // One-time password: generated here, returned once, never stored raw.
    const oneTimePassword = randomBytes(ONE_TIME_PASSWORD_BYTES).toString(
      "base64url",
    );

    try {
      await auth.api.createUser({
        headers: fromNodeHeaders(request.headers),
        body: {
          name: trimmed,
          email: syntheticEmail(trimmed),
          password: oneTimePassword,
          role: "user",
          // Plugin fields (username) travel via `data` on server APIs.
          data: { username: trimmed },
        },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);

      app.log.warn({ err: message, username: trimmed }, "admin: create user rejected");

      return reply.code(409).send({ error: "username unavailable" });
    }

    app.log.info({ username: trimmed }, "admin: account created");

    const response: CreateAccountResponse = { username: trimmed, oneTimePassword };

    return reply.code(201).send(response);
  });

  app.post("/api/admin/users/:id/role", async (request, reply) => {
    if (!(await requireAdmin(request))) {
      return reply.code(403).send({ error: "admins only" });
    }

    const { id } = request.params as { id: string };
    const { role } = (request.body ?? {}) as { role?: string };

    if (role !== "admin" && role !== "user") {
      return reply.code(422).send({ error: "invalid role" });
    }

    const [target] = await db
      .select()
      .from(userTable)
      .where(eq(userTable.id, id));

    if (!target) {
      return reply.code(404).send({ error: "no such user" });
    }

    // Demoting the last admin would brick the instance (3c guard).
    if (
      target.role === "admin" &&
      role !== "admin" &&
      (await otherAdminCount(id)) === 0
    ) {
      return reply.code(409).send({ error: "last admin" });
    }

    await auth.api.setRole({
      headers: fromNodeHeaders(request.headers),
      body: { userId: id, role },
    });

    app.log.info({ userId: id, role }, "admin: role changed");

    return { ok: true };
  });

  app.delete("/api/admin/users/:id", async (request, reply) => {
    if (!(await requireAdmin(request))) {
      return reply.code(403).send({ error: "admins only" });
    }

    const { id } = request.params as { id: string };

    const [target] = await db
      .select()
      .from(userTable)
      .where(eq(userTable.id, id));

    if (!target) {
      return reply.code(404).send({ error: "no such user" });
    }

    // Deleting the last admin would brick the instance (3c guard).
    if (target.role === "admin" && (await otherAdminCount(id)) === 0) {
      return reply.code(409).send({ error: "last admin" });
    }

    await auth.api.removeUser({
      headers: fromNodeHeaders(request.headers),
      body: { userId: id },
    });

    app.log.info({ userId: id }, "admin: account deleted");

    return { ok: true };
  });
}
