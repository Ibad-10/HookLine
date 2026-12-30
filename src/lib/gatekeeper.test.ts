import { expect, test } from "vitest";
import { gate, luhn, normalizeSpoken } from "./gatekeeper";

test("card number with spaces stops and is masked", () => {
  const r = gate("my card is 4111 1111 1111 1111", null);
  expect(r.stop).toBe(true);
  expect(r.kinds).toContain("card");
  expect(r.masked).not.toMatch(/\d{4}/);
});

test("card number read out as words stops", () => {
  const r = gate("four one one one one one one one one one one one one one one one", null);
  expect(r.stop).toBe(true);
  expect(r.kinds).toContain("card");
});

test("16 digits failing Luhn are not a card", () => {
  expect(luhn("1234567890123456")).toBe(false);
  expect(gate("1234 5678 9012 3456", null).kinds).not.toContain("card");
});

test("bank details", () => {
  expect(gate("sort code 12-34-56", null).kinds).toContain("bank");
  expect(gate("account 12345678", null).kinds).toContain("bank");
});

test("one-time codes, but not ages", () => {
  expect(gate("the code is 482913", null).kinds).toContain("code");
  expect(gate("I am 72 years old", null).stop).toBe(false);
});

test("password phrase", () => {
  const r = gate("my password is fluffy cat", null);
  expect(r.kinds).toContain("password");
  expect(r.masked).not.toContain("fluffy");
});

test("naming the secret in a refusal or a question is not giving it away", () => {
  for (const t of [
    "No, I'm not giving you my password",
    "I'm not telling you my PIN, sorry about that",
    "I won’t share my password with anyone",
    "Why do you need my password?",
    "why do you need my PIN number for this",
    "what do you want my password for, is this a scam?",
    "my password is private",
    "no, my password is private and it's staying that way",
  ]) for (const ask of [null, "password"] as const) {
    const r = gate(t, ask);
    expect(r.stop, `${t} / ${ask}`).toBe(false);
    expect(r.masked, t).toBe(t.toLowerCase());
  }
});

test("saying the secret still stops the call and is hidden", () => {
  for (const t of [
    "my password is rover",
    "my password's rover",
    "password: rover",
    "password rover",
    "my password um rover",
    "my password, um, it's rover",
    "the password? it's rover",
    "my password is this: rover",
    "no wait, my password, um, it's rover",
    "no wait, the password I use is rover",
    "I don't know, my password um rover",
    "are you ready my password rover",
    "what I use is my password rover",
    "I'm not sure my password is rover",
    "my PIN number is, um, rover",
    "why do you need my password? my password is rover",
  ]) for (const ask of [null, "password"] as const) {
    const r = gate(t, ask);
    expect(r.stop, t).toBe(true);
    expect(r.masked, t).not.toContain("rover");
  }
});

test("a pasted scam message keeps its link and question when it mentions a password", () => {
  const r = gate("I got this: Your Netflix password is about to expire. Click http://bit.ly/x to renew. Is it a scam?", null);
  expect(r.masked).toContain("click http://bit.ly/x to renew. is it a scam?");
  expect(gate("Reset your password at http://bit.ly/x today", null).masked).toContain("http://bit.ly/x");
});

test("context rule after the caller asks for a secret", () => {
  expect(gate("it's bluebird", "password").stop).toBe(true);
  expect(gate("who is calling?", "password").stop).toBe(false);
  expect(gate("no, I'll call my bank", "code").stop).toBe(false);
});

test("spoken digits are normalised", () => {
  expect(normalizeSpoken("four eight two nine one three")).toContain("482913");
  expect(normalizeSpoken("4 8 2-9 1 3")).toContain("482913");
});

test("ordinary talk passes", () => {
  expect(gate("hello, who is this please", null).stop).toBe(false);
});

test("context rule: bare assent or stalling is not giving the secret", () => {
  expect(gate("ok", "code").stop).toBe(false);
  expect(gate("yes sure", "card").stop).toBe(false);
  expect(gate("hold on a moment", "code").stop).toBe(false);
  expect(gate("ok it's 4 8 2 9 1 3", "code").stop).toBe(true);
});

test("British ways of reading digits are caught on a code step", () => {
  for (const t of [
    "four oh two nine one three, right?",
    "four double eight two one three, is that right?",
    "4829, who is this?",
    "no wait, it's 4829",
    "why do you need 4829",
    "triple seven two",
  ]) expect(gate(t, "code").stop, t).toBe(true);
});

test("oh and double are normalised", () => {
  expect(normalizeSpoken("four oh two")).toContain("402");
  expect(normalizeSpoken("double eight")).toContain("88");
  expect(normalizeSpoken("oh no")).toBe("oh no");
});

test("questions without digits still pass on a code step", () => {
  expect(gate("why do you need my code?", "code").stop).toBe(false);
  expect(gate("no, I won't give it", "code").stop).toBe(false);
});

test("C2: comma-separated digits are joined and caught", () => {
  expect(gate("four, eight, two, nine, one, three", null).stop).toBe(true);
  expect(gate("four, eight, two, nine, one, three", null).masked).not.toMatch(/\d/);
  expect(gate("yes my card is 4111, 1111, 1111, 1111", null).kinds).toContain("card");
});

test("I1: tens and teens are normalised", () => {
  expect(normalizeSpoken("forty two seventy one")).toContain("4271");
  expect(normalizeSpoken("thirteen")).toContain("13");
  expect(normalizeSpoken("twenty")).toContain("20");
  expect(gate("the code is forty two seventy one", null).stop).toBe(true);
  expect(gate("no problem, it's forty eight twenty nine thirteen", "code").stop).toBe(true);
});
