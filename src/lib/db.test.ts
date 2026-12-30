import { expect, test, vi } from "vitest";
import { db, migrate } from "./db";

test("migrate creates tables and is idempotent", async () => {
  await migrate();
  await migrate();
  await db().execute({
    sql: "INSERT INTO learners (id, nickname, created_at) VALUES (?, ?, ?)",
    args: ["l1", "Sam", 1],
  });
  const r = await db().execute("SELECT nickname FROM learners WHERE id = 'l1'");
  expect(r.rows[0].nickname).toBe("Sam");
});

test("a failed migration is tried again on the next request", async () => {
  vi.resetModules();
  const fresh = await import("./db");
  vi.spyOn(fresh.db(), "batch").mockRejectedValueOnce(new Error("timeout"));
  await expect(fresh.migrate()).rejects.toThrow("timeout");
  await expect(fresh.migrate()).resolves.toBeUndefined();
});
