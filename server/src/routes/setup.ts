import type { FastifyInstance } from "fastify";
import { count } from "drizzle-orm";
import type { Db } from "../db/connection.js";
import { user as userTable } from "../db/schema.js";

/**
 * The instance's setup state (3c): the login page switches between
 * first-run administrator setup and everyday sign-in on this. Public
 * by design — it reveals only "is this instance claimed yet".
 */
export function registerSetupRoute(app: FastifyInstance, db: Db): void {
  app.get("/api/setup", async () => {
    const [row] = await db.select({ value: count() }).from(userTable);

    return { needsSetup: (row?.value ?? 0) === 0 };
  });
}
