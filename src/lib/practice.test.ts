import { beforeEach, expect, test, vi } from "vitest";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "u" }),
  currentUser: async () => ({ primaryEmailAddress: { emailAddress: "a@example.com" } }),
}));
const llm = vi.hoisted(() => ({ writeCall: vi.fn(async () => null), writeEmail: vi.fn(async () => null) }));
vi.mock("@/lib/tasks/caller", () => ({ writeCall: llm.writeCall }));
vi.mock("@/lib/tasks/mailer", () => ({ writeEmail: llm.writeEmail }));
import { POST as call } from "@/app/api/phone/call/route";
import { POST as email } from "@/app/api/practice/email/route";
import { resolveLearner } from "./account";
import { defaultPrefs } from "./contact";
import { db } from "./db";

const sent = vi.fn(async () => Response.json({}));
beforeEach(async () => {
  for (const k of ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER", "RESEND_API_KEY", "AGENT_SECRET"]) vi.stubEnv(k, "test");
  vi.stubEnv("ELEVENLABS_PHONE_NUMBER_ID", "");
  vi.stubGlobal("fetch", sent);
  sent.mockClear();
  const id = await resolveLearner("u", null, "U");
  const prefs = { ...defaultPrefs(), phone: { on: true, number: "+441", at: 1, verified: true }, email: { on: true, at: 1 } };
  await db().execute({ sql: "UPDATE learners SET contact_prefs = ? WHERE id = ?", args: [JSON.stringify(prefs), id] });
});

test.each([
  ["phone", call, llm.writeCall],
  ["email", email, llm.writeEmail],
] as const)("S6: %s requests sent together only write and send one", async (channel, post, write) => {
  const all = await Promise.all(Array.from({ length: 5 }, () => post()));
  expect(all.map((r) => r.status).sort()).toEqual([200, 429, 429, 429, 429]);
  expect(write).toHaveBeenCalledTimes(1);
  expect(sent).toHaveBeenCalledTimes(1);
  const { rows } = await db().execute({ sql: "SELECT scenario FROM practice_sends WHERE channel = ?", args: [channel] });
  expect(rows).toHaveLength(1);
  expect(rows[0].scenario).toBeTruthy(); // the review page records progress against it
});
