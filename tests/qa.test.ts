import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { qaBatch } from '../epignosis/qa.ts'
import { appStage } from '../epignosis/diagnostics.ts'
import { research } from '../epignosis/research.ts'
import { FreeQuota } from '../epignosis/availability.ts'
import { reading } from '../epignosis/reading.ts'
import { recommendedModel } from '../epignosis/models.ts'

test('telemetry only accepts fixed categories, coarse measurements and ephemeral session codes', () => {
  const input = {
    session: randomUUID(),
    platform: 'ios',
    events: [{ type: 'draft', duration: '1_5s', volume: '6_20' }],
  }
  assert(qaBatch.safeParse(input).success)
  for (const extra of [
    { text: 'private' },
    { url: 'https://example.org' },
    { key: 'x' },
    { stack: 'exception' },
    { duration: '6.7s' },
    { mode: 'private' },
    { type: 'raw' },
  ]) {
    assert(!qaBatch.safeParse({ ...input, events: [{ ...input.events[0], ...extra }] }).success)
  }
  assert(!qaBatch.safeParse({ ...input, ip: 'hidden' }).success)
  assert(!qaBatch.safeParse({ ...input, events: Array(33).fill({ type: 'open' }) }).success)
})
test('production always uses the tester view, even if promoted from a debug preview', () => {
  assert.equal(appStage({}), 'tester')
  assert.equal(appStage({ VERCEL_ENV: 'preview', COPTIC_STAGE: 'dev' }), 'dev')
  assert.equal(appStage({ VERCEL_ENV: 'production', COPTIC_STAGE: 'dev' }), 'production')
})
test('a shared free quota stops model retries without stopping reference lookup', async (t) => {
  let calls = 0,
    lookups = 0
  const issues: string[] = []
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return Response.json({ error: { message: 'Rate limit exceeded: free-models-per-day.' } }, { status: 429 })
  })
  const quota = new FreeQuota()
  for (const q of ['Can you pull all commentary on 1 John 5:16?', 'What about fasting?']) {
    await research(q, [], {
      apiKey: 'test',
      web: false,
      workflow: 'deep',
      deep: true,
      planner: true,
      quota,
      signal: AbortSignal.timeout(10000),
      model: { id: recommendedModel, name: 'test', reasoning: true, structured: true, tools: true },
      search: () => {
        lookups++
        return [{ source: 'Book', text: 'passage' }]
      },
      problem: (issue) => issues.push(issue),
    })
  }
  assert(lookups >= 2)
  assert.equal(calls, 1)
  assert.deepEqual(issues, ['provider_quota', 'provider_quota'])
})
test('fallback study guides distinguish numbered letters, include primary links and label coverage', () => {
  const guide = reading('Can you pull all commentary on 1 John 5:16?', [], false)
  assert(guide?.kind === 'Guide')
  assert.equal(guide.links?.length, 4)
  assert.match(guide.answer, /selection/)
  assert(!reading('ECF commentary on John 5:16', [], false)?.answer.includes('Ambrose'))
  const support = reading('Changing my confessor after a hurtful conversation', [], true)
  assert.match(support!.answer, /another priest/)
})
