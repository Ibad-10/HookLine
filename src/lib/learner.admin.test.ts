import { expect, test, vi } from "vitest";
let status: string | null = null;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: "u" }),
  currentUser: async () => ({ emailAddresses: [{ emailAddress: "Boss@example.com", verification: status && { status } }] }),
}));
import { isAdmin } from "./learner";

test("S5: an admin address only counts once it is verified", async () => {
  vi.stubEnv("ADMIN_EMAILS", "boss@example.com");
  expect(await isAdmin()).toBe(false);
  status = "unverified";
  expect(await isAdmin()).toBe(false);
  status = "verified";
  expect(await isAdmin()).toBe(true);
});
