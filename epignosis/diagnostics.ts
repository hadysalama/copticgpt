import { randomUUID } from 'node:crypto'
import { neon } from '@neondatabase/serverless'
import { waitUntil } from '@vercel/functions'
import { initializeBudget } from './budget.ts'

type Mode = 'ask' | 'deep' | 'agent'
type Outcome =
  'started' | 'answered' | 'no_evidence' | 'sources_only' | 'guide' | 'error' | 'cancelled' | 'timeout'
export type Stage =
  | 'planning'
  | 'direct'
  | 'planner'
  | 'planner_slot'
  | 'answer_slot'
  | 'rewrite_language'
  | 'rewrite_quote'
  | 'rewrite_copy'
  | 'library'
  | 'patristics'
  | 'comparison'
  | 'calendar'
  | 'readings'
  | 'lexicon'
  | 'scripture'
  | 'quotation'
  | 'archives'
  | 'web'
  | 'answer'
  | 'validation'
  | 'retry'
export type Issue =
  | 'provider_length'
  | 'incomplete_answer'
  | 'unknown_citation'
  | 'invalid_json'
  | 'timeout'
  | 'provider_quota'
  | 'app_quota'
  | 'budget_error'
  | 'provider_busy'
  | 'provider_error'
  | 'invalid_answer'
  | 'lookup_error'
  | 'no_matches'
  | 'cancelled'
  | 'server_error'

export function appStage(env: NodeJS.ProcessEnv) {
  if (env.VERCEL_ENV === 'production' || env.VERCEL_TARGET_ENV === 'production') return 'production'
  return env.COPTIC_STAGE === 'dev' ? 'dev' : 'tester'
}
export function releaseId(env: NodeJS.ProcessEnv) {
  return (env.VERCEL_DEPLOYMENT_ID || env.VERCEL_URL || env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 100)
}
export function database(url: string) {
  return neon(url, { fetchOptions: { signal: AbortSignal.timeout(6000) } })
}
// Dedicated preview database. The runtime writes only metadata to this table.
export async function initialize(url: string) {
  await initializeBudget(database(url))
  const sql = database(url)
  await sql`CREATE TABLE IF NOT EXISTS epignosis_preview_runs (
    request_id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    model varchar(180) NOT NULL,
    mode varchar(8) NOT NULL,
    web boolean NOT NULL,
    outcome varchar(24) NOT NULL,
    duration_ms integer NOT NULL,
    steps jsonb NOT NULL,
    citations smallint NOT NULL,
    issue varchar(24)
  )`
  await sql`ALTER TABLE epignosis_preview_runs
    ADD COLUMN IF NOT EXISTS stage varchar(12) NOT NULL DEFAULT 'legacy',
    ADD COLUMN IF NOT EXISTS release varchar(100) NOT NULL DEFAULT 'legacy',
    ADD COLUMN IF NOT EXISTS report varchar(20)`
}
export function diagnostic(env: NodeJS.ProcessEnv, model: string, mode: Mode, web: boolean) {
  const id = randomUUID()
  const start = Date.now()
  const steps: { stage: Stage; ms: number; count?: number }[] = []
  let issue: Issue | undefined,
    ended = false
  const url = env.DIAGNOSTICS_DATABASE_URL
  function mark(stage: Stage, count?: number) {
    if (!ended && steps.length < 28) steps.push({ stage, ms: Date.now() - start, count })
  }
  const record = async (outcome: Outcome, citations: number) => {
    if (!url) return
    const sql = database(url)
    const elapsed = Date.now() - start
    const serialized = JSON.stringify(steps)
    // If the final insert wins the race, the earlier 'started' insert
    // cannot overwrite it. A hard process timeout leaves a detectable row.
    await sql`INSERT INTO epignosis_preview_runs
      (request_id,model,mode,web,outcome,duration_ms,steps,citations,issue,stage,release)
      VALUES (${id},${model},${mode},${web},${outcome},${elapsed},${serialized}::jsonb,${citations},${issue ?? null},${appStage(env)},${releaseId(env)})
      ON CONFLICT (request_id) DO UPDATE SET outcome=excluded.outcome,
        duration_ms=excluded.duration_ms,steps=excluded.steps,citations=excluded.citations,
        issue=excluded.issue WHERE excluded.outcome <> 'started'`
    if (outcome !== 'started')
      await sql`DELETE FROM epignosis_preview_runs WHERE created_at < now() - interval '7 days'`
  }
  const schedule = (outcome: Outcome, citations = 0) => {
    if (!url) return
    const task = record(outcome, citations).catch(() =>
      console.warn('Preview diagnostic write unavailable', id),
    )
    if (env.VERCEL) waitUntil(task)
  }
  mark('planning')
  schedule('started')
  return {
    id,
    details: () => ({ model, issue, elapsed: Date.now() - start, steps: [...steps] }),
    mark,
    problem: (kind: Issue) => {
      issue = kind
    },
    finish: (outcome: Outcome, citations = 0) => {
      if (ended) return
      ended = true
      schedule(outcome, citations)
    },
  }
}
