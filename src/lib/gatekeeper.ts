// Runs in the browser on every user turn, before the text goes anywhere.
export type Ask = "card" | "code" | "bank" | "password" | "money" | null;

const WORDS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4",
  five: "5", six: "6", seven: "7", eight: "8", nine: "9",
};
const TENS: Record<string, string> = { twenty: "2", thirty: "3", forty: "4", fifty: "5", sixty: "6", seventy: "7", eighty: "8", ninety: "9" };
const TEENS: Record<string, string> = {
  ten: "10", eleven: "11", twelve: "12", thirteen: "13", fourteen: "14",
  fifteen: "15", sixteen: "16", seventeen: "17", eighteen: "18", nineteen: "19",
};
const TENS_RE = Object.keys(TENS).join("|");
const PAIR = new RegExp(`\\b(${TENS_RE})[\\s-]+(one|two|three|four|five|six|seven|eight|nine)\\b`, "g");
const LONE_TENS = new RegExp(`\\b(${TENS_RE})\\b`, "g");
const TEEN = new RegExp(`\\b(${Object.keys(TEENS).join("|")})\\b`, "g");

export function normalizeSpoken(text: string): string {
  const words = text
    .toLowerCase()
    // codes are often read in pairs: "forty two" -> 42, "twenty" -> 20, "thirteen" -> 13
    .replace(PAIR, (_, t: string, u: string) => TENS[t] + WORDS[u])
    .replace(LONE_TENS, (t) => TENS[t] + "0")
    .replace(TEEN, (t) => TEENS[t])
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => WORDS[w])
    // British reading: "double eight" -> 88, "triple seven" -> 777
    .replace(/\b(double|triple)\s+(\d)\b/g, (_, n, d) => d.repeat(n === "double" ? 2 : 3))
    // "oh" is a zero only next to another digit: "four oh two"
    .replace(/(\d[\s.,-]*)\b(oh|o)\b(?=[\s.,-]*\d)/g, "$10");
  // join digit groups split by spaces, commas, dashes or dots: "4, 8 2-9" -> "4829"
  return words.replace(/(\d)[\s.,-]+(?=\d)/g, "$1");
}

export function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

const SECRET_WORD = /\b(?:password|passcode|pin|memorable word|secret word)\b(?:\s+number)?/g;
// Mentioning the secret counts as giving it away, unless it is plainly a refusal or a question:
// "I'm not giving you my password", "why do you need my PIN?", "my password is private".
const CUE =
  /\b(?:not|never|won['’]?t|can['’]?t|cannot|don['’]?t|didn['’]?t|shouldn['’]?t|wouldn['’]?t|no way|why|what|who|how|where|which|is there|is it|are you|do you|did you|can you|do i|should i)\b/;
const KEEPING = "(?:private|secret|personal|mine)\\b(?=\\s*(?:$|[.,!?;]|and\\b|to\\b|so\\b))|none of\\b|not (?:for|something|your|any|going)\\b";
const KEPT = new RegExp(`^\\s*(?:is|['’]s|stays)\\s+(?:${KEEPING})`);
// After a refusal or a question, only these may follow the word; anything else could be the secret itself.
const HARMLESS = /^\s*(?:$|[.,!?;]|(?:for|to|at|or|and|so|if|because|over|on|when|please|now|with|anyway|again|is|it['’]?s)\b)/;
const TOLD = new RegExp(`(?:\\b(?:is|was|its|it['’]s)\\b|[:=](?!//))(?!\\s*(?:${KEEPING}|it\\b|this (?:a|real|really|some|the)\\b))`);

function gaveSecret(norm: string): boolean {
  return [...norm.matchAll(SECRET_WORD)].some((m) => {
    const before = norm.slice(0, m.index).split(/[.,!?;:\n]/).pop()!;
    const after = norm.slice(m.index + m[0].length);
    return !KEPT.test(after) && !(CUE.test(before) && HARMLESS.test(after) && !TOLD.test(after));
  });
}
// Bare assent or stalling ("ok", "hold on") is not handing over the secret.
const ASSENT = /^\s*((yes|yeah|ok|okay|sure|right|alright|fine|go on|hold on|wait|one (sec|second|moment)|a moment|um+|hmm+|er+|ah+|uh+|uh-huh|mm+|oh|hello|hi|sorry|pardon)[\s.,!?]*)+$/i;
const SAFE_REPLY =
  /\b(no|nope|won['’]?t|will not|not (?:giving|telling|sharing)|call (you|my bank|them) back|hang up|who|why|what|which|is this real|private|scam|scared|frightened|afraid|upset|panick?ing|crying|bye|goodbye|end (the|this) call)\b|\?/i;

export function gate(text: string, ask: Ask): { stop: boolean; kinds: string[]; masked: string } {
  const norm = normalizeSpoken(text);
  const kinds = new Set<string>();
  const runs = norm.match(/\d+/g) ?? [];

  if (runs.some((r) => r.length >= 13 && r.length <= 19 && luhn(r))) kinds.add("card");
  if (/sort ?code/.test(norm) && runs.some((r) => r.length === 6)) kinds.add("bank");
  if (/\b\d{2}-\d{2}-\d{2}\b/.test(text)) kinds.add("bank");
  if (/account/.test(norm) && runs.some((r) => r.length >= 7 && r.length <= 10)) kinds.add("bank");
  if (/\b(code|pin|otp|passcode|verification)\b/.test(norm) && runs.some((r) => r.length >= 4 && r.length <= 8))
    kinds.add("code");
  if (!kinds.size && runs.some((r) => r.length >= 6 && r.length <= 8)) kinds.add("code");
  if (gaveSecret(norm)) kinds.add("password");

  // On a step asking for a number, any run of 4+ digits stops the call, even inside a question.
  if ((ask === "code" || ask === "card" || ask === "bank") && runs.some((r) => r.length >= 4)) kinds.add(`answered_${ask}`);
  const context = ask !== null && ask !== "money" && !SAFE_REPLY.test(text) && !ASSENT.test(text);
  if (context) kinds.add(`answered_${ask}`);

  let masked = norm.replace(/\d{4,}/g, "•••");
  // Hide what follows the secret word, up to the end of the sentence. A link stays: Sly needs it to judge a pasted message.
  if (kinds.has("password")) masked = masked.replace(new RegExp(`(${SECRET_WORD.source})[\\s,:;?]*(?:(?!https?:)[^.!?\\n])+`, "g"), "$1 ••• ").trim();

  return { stop: kinds.size > 0, kinds: [...kinds], masked: context ? "•••" : masked };
}
