import { expect, test } from "vitest";
import { allow } from "./limits";

test("S6: uses counted at the same moment can't go over the limit", async () => {
  const all = await Promise.all(Array.from({ length: 10 }, () => allow("t", "w", 3, 60_000)));
  expect(all.filter(Boolean)).toHaveLength(3);
});
