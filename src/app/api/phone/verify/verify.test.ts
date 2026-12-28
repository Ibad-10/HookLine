import { beforeEach, expect, test, vi } from "vitest";
let user = "";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: user }), currentUser: async () => null }));
import { resolveLearner } from "@/lib/account";
import { defaultPrefs } from "@/lib/contact";
import { db } from "@/lib/db";
import { POST } from "./route";

const twilio = vi.fn(async () => Response.json({}));
beforeEach(() => {
  vi.stubEnv("TWILIO_VERIFY_SID", "test");
  vi.stubEnv("ELEVENLABS_AGENT_ID", "");
  vi.stubGlobal("fetch", twilio);
  twilio.mockReset().mockImplementation(async () => Response.json({}));
});

async function signIn(name: string, number: string) {
  user = name;
  const id = await resolveLearner(name, null, name);
  await db().execute({ sql: "UPDATE learners SET contact_prefs = ? WHERE id = ?", args: [JSON.stringify({ ...defaultPrefs(), phone: { on: true, number, at: 1 } }), id] });
  return id!;
}
const send = () => POST(new Request("http://x", { method: "POST", body: "{}" }));

test("S4: requests sent together only text once", async () => {
  await signIn("a", "+441");
  const all = await Promise.all(Array.from({ length: 5 }, send));
  expect(all.filter((r) => r.status === 200)).toHaveLength(1);
  expect(twilio).toHaveBeenCalledTimes(1);
});

test("S4: a number gets at most 3 texts a day, whichever account asks", async () => {
  for (const u of ["b", "c", "d"]) { await signIn(u, "+442"); expect((await send()).status).toBe(200); }
  await signIn("e", "+442");
  expect((await send()).status).toBe(429);
  expect(twilio).toHaveBeenCalledTimes(3);
});

test("S4: a text that fails to send leaves the earlier code working and no wait", async () => {
  const id = await signIn("f", "+443");
  const old = [id, "+443", "h", Date.now() + 5 * 60_000, 2];
  await db().execute({ sql: "INSERT INTO phone_codes (learner_id, number, hash, expires_at, tries) VALUES (?, ?, ?, ?, ?)", args: old });
  twilio.mockImplementation(async () => Response.json({ message: "no" }, { status: 400 }));
  expect((await send()).status).toBe(502);
  expect(Object.values((await db().execute({ sql: "SELECT * FROM phone_codes WHERE learner_id = ?", args: [id] })).rows[0])).toEqual(old);
});

test("S4: texts stop at the daily total across all numbers", async () => {
  await db().execute({
    sql: "WITH RECURSIVE c(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM c WHERE n < 50) INSERT INTO usage_log (kind, who, at) SELECT 'code-sms-all', 'all', ? FROM c",
    args: [Date.now()],
  });
  await signIn("g", "+444");
  expect((await send()).status).toBe(429);
  expect(twilio).not.toHaveBeenCalled();
});
