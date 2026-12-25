import { z } from 'zod'
import { actions, durations, volumes, faults, platforms, modes } from '../web/src/qa-schema.ts'
import { database, appStage, releaseId, initialize } from './diagnostics.ts'

const event = z.strictObject({
  type: z.enum(actions),
  duration: z.enum(durations).optional(),
  volume: z.enum(volumes).optional(),
  mode: z.enum(modes).optional(),
  fault: z.enum(faults).optional(),
})
export const qaBatch = z.strictObject({
  session: z.uuidv4(),
  platform: z.enum(platforms),
  events: z.array(event).min(1).max(32),
})
export async function setupQA(url: string) {
  await initialize(url)
  const sql = database(url)
  await sql`CREATE TABLE IF NOT EXISTS epignosis_preview_qa (
    created_at timestamptz NOT NULL DEFAULT now(),
    session_id uuid NOT NULL,
    release varchar(100) NOT NULL,
    platform varchar(8) NOT NULL,
    events jsonb NOT NULL)`
  await sql`ALTER TABLE epignosis_preview_qa ADD COLUMN IF NOT EXISTS stage varchar(12) NOT NULL DEFAULT 'legacy'`
  await sql`CREATE INDEX IF NOT EXISTS preview_qa_time ON epignosis_preview_qa (created_at)`
}
let nextPrune = 0
export async function recordQA(url: string, env: NodeJS.ProcessEnv, batch: z.infer<typeof qaBatch>) {
  const sql = database(url)
  const release = releaseId(env)
  await sql`INSERT INTO epignosis_preview_qa (session_id,release,platform,events,stage)
    VALUES (${batch.session}::uuid,${release.slice(0, 100)},${batch.platform},${JSON.stringify(batch.events)}::jsonb,${appStage(env)})`
  if (Date.now() > nextPrune) {
    nextPrune = Date.now() + 60 * 60 * 1000
    await sql`DELETE FROM epignosis_preview_qa WHERE created_at < now() - interval '7 days'`
  }
}
