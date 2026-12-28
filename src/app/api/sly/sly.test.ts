import { expect, test, vi } from "vitest";
let cookie = "";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: cookie }) }) }));
const askSly = vi.hoisted(() => vi.fn(async () => ({ verdict: "question", answer: "Hi", flags: [], do: "" })));
vi.mock("@/lib/tasks/sly", () => ({ askSly }));
import { db } from "@/lib/db";
import { POST } from "./route";

const ask = (ip: string) => {
  cookie = crypto.randomUUID(); // a made-up guest id every time
  return POST(new Request("http://x", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify({ text: "is this a scam?" }) }));
};

test("S1: changing the guest cookie doesn't reset the chat limit", async () => {
  for (let i = 0; i < 20; i++) expect((await ask("1.1.1.1")).status).toBe(200);
  expect((await ask("1.1.1.1")).status).toBe(429);
  expect((await ask("2.2.2.2")).status).toBe(200);
  expect(askSly).toHaveBeenCalledTimes(21);
});

test("S1: a daily cap across everyone stops the paid calls", async () => {
  await db().execute({
    sql: "WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 1000) INSERT INTO usage_log (kind, who, at) SELECT 'sly-all', 'all', ? FROM c",
    args: [Date.now()],
  });
  askSly.mockClear();
  expect((await ask("3.3.3.3")).status).toBe(429);
  expect(askSly).not.toHaveBeenCalled();
});
