// Spending and nuisance limits for paid or outward-facing actions (voices, phone calls).
import { db, migrate } from "./db";

// True if "who" may do "kind" now (fewer than max in the last windowMs); records the use if so.
export async function allow(kind: string, who: string, max: number, windowMs: number): Promise<boolean> {
  await migrate();
  const now = Date.now();
  // Counted and recorded in one statement, so requests sent together can't all slip under the limit.
  const r = await db().execute({
    sql: "INSERT INTO usage_log (kind, who, at) SELECT ?, ?, ? WHERE (SELECT count(*) FROM usage_log WHERE kind = ? AND who = ? AND at > ?) < ?",
    args: [kind, who, now, kind, who, now - windowMs, max],
  });
  return r.rowsAffected === 1;
}
