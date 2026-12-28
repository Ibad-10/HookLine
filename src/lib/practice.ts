// Shared helpers for real-channel practice (design doc section 16).
import { randomUUID } from "node:crypto";
import { defaultPrefs, type Stored } from "./contact";
import { db, migrate } from "./db";

export const PUBLIC_URL = () => process.env.PUBLIC_URL || "https://hookline-one-iota.vercel.app";

export async function contactPrefs(learnerId: string): Promise<Stored> {
  await migrate();
  const r = await db().execute({ sql: "SELECT contact_prefs FROM learners WHERE id = ?", args: [learnerId] });
  const v = r.rows[0]?.contact_prefs;
  return v ? { ...defaultPrefs(), ...JSON.parse(String(v)) } : defaultPrefs();
}

// One real call or email per channel every 5 minutes per learner.
export const GAP_MS = 5 * 60_000;

// Takes the slot in one statement, before any paid work, so requests sent together can't share it.
// Null means the last send was too recent. A failed send keeps its slot: the paid writing already ran.
export async function reserveSend(learnerId: string, channel: string): Promise<string | null> {
  const id = randomUUID();
  const now = Date.now();
  const r = await db().execute({
    sql: `INSERT INTO practice_sends (id, learner_id, channel, sent_at) SELECT ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM practice_sends WHERE learner_id = ? AND channel = ? AND sent_at > ?)`,
    args: [id, learnerId, channel, now, learnerId, channel, now - GAP_MS],
  });
  return r.rowsAffected === 1 ? id : null;
}
