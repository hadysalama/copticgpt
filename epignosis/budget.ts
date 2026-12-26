import { neon } from '@neondatabase/serverless'

export type Purpose = 'planner' | 'answer'
export type Decision = 'allow' | 'daily' | 'busy' | 'offline'
export type Reserve = (purpose: Purpose) => Promise<boolean> | boolean
type Sql = (chunks: TemplateStringsArray, ...values: number[]) => PromiseLike<{ calls?: unknown }[]>

// The preview and tester share a provider account. A reservation is for one
// HTTP request, including uncompleted requests, corrections and short retries.
// No prompt, key, IP address, user identity or model ID belongs in this table.
export async function initializeBudget(sql: Sql) {
  await sql`CREATE TABLE IF NOT EXISTS epignosis_free_usage (
    day date PRIMARY KEY,
    calls bigint NOT NULL CHECK (calls > 0),
    minute timestamptz NOT NULL,
    burst smallint NOT NULL CHECK (burst BETWEEN 1 AND 20)
  )`
}

// Both predicates run under the row lock. Two concurrent Vercel instances
// cannot spend the same final slot. Clock and day boundary come from Postgres.
export async function takeSlot(sql: Sql, daily: number, minute: number, observed = 0): Promise<Decision> {
  if (observed >= daily) return 'daily'
  const rows = await sql`
    INSERT INTO epignosis_free_usage AS usage
       (day, calls, minute, burst)
    VALUES ((statement_timestamp() AT TIME ZONE 'UTC')::date, ${observed + 1},
            date_trunc('minute',statement_timestamp()), 1)
    ON CONFLICT (day) DO UPDATE SET
      calls = GREATEST(usage.calls + 1, EXCLUDED.calls),
      minute = GREATEST(usage.minute, EXCLUDED.minute),
      burst = CASE WHEN usage.minute < EXCLUDED.minute THEN 1 ELSE usage.burst + 1 END
    WHERE usage.calls < ${daily}
      AND (usage.minute < EXCLUDED.minute OR usage.burst < ${minute})
    RETURNING calls`
  if (rows.length) return 'allow'
  // Only a denied request needs this lookup to distinguish a brief wait from
  // the end of today's allowance. It cannot grant a second reservation.
  const [row] = await sql`SELECT calls FROM epignosis_free_usage
    WHERE day = (statement_timestamp() AT TIME ZONE 'UTC')::date`
  return row && Number(row.calls) >= daily ? 'daily' : 'busy'
}

export function callBudget(env: NodeJS.ProcessEnv) {
  const daily = Number(env.DAILY_AI_LIMIT ?? 200)
  if (!Number.isSafeInteger(daily) || daily < 0) throw Error('Invalid daily limit')
  const url = env.DIAGNOSTICS_DATABASE_URL
  let day = -1,
    minute = -1,
    calls = 0,
    burst = 0
  return async (purpose: Purpose, provider?: { limit: number; used: number }): Promise<Decision> => {
    // Optional tool planning may never spend the last answer slot.
    const leave = purpose === 'planner' ? 1 : 0
    // The provider may also have counted traffic before deployment. Take the
    // higher count, never the sum, to avoid double-charging earlier requests.
    const observed = provider?.used ?? 0
    const dayLimit = Math.min(daily, provider?.limit ?? daily) - leave
    const minuteLimit = 20 - leave
    if (observed >= dayLimit) return 'daily'
    if (url) {
      try {
        const sql = neon(url, { fetchOptions: { signal: AbortSignal.timeout(2500) } })
        return await takeSlot(sql, dayLimit, minuteLimit, observed)
      } catch {
        // A failed write may have committed. Retrying it or using a separate
        // counter would risk spending twice, so keep local retrieval available.
        return 'offline'
      }
    }
    // Standalone installations without a database have one process-local counter.
    const now = Date.now()
    const today = Math.floor(now / 86_400_000)
    const period = Math.floor(now / 60_000)
    if (day !== today) {
      day = today
      calls = 0
    }
    if (minute !== period) {
      minute = period
      burst = 0
    }
    calls = Math.max(calls, observed)
    if (calls >= dayLimit) return 'daily'
    if (burst >= minuteLimit) return 'busy'
    calls++
    burst++
    return 'allow'
  }
}
