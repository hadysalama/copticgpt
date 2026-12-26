import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { qaBatch } from '../epignosis/qa.ts'
import { appStage } from '../epignosis/diagnostics.ts'
import { research } from '../epignosis/research.ts'
import { FreeQuota } from '../epignosis/availability.ts'
import { reading, readyGuide } from '../epignosis/reading.ts'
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
test('a busy endpoint does not pause other providers or mark the daily free quota spent', async () => {
  const quota = new FreeQuota()
  for (const message of [
    'Quota exceeded for tokens per minute on this model',
    'Daily token budget exhausted for a provider',
    'Rate limit exceeded: free-models-per-minute.',
    'This endpoint has 1000 requests per day.',
  ]) {
    await quota.check(Response.json({ error: { message } }, { status: 429 }))
    assert.equal(quota.exhausted(), false)
  }
  await quota.check(
    Response.json({ error: { message: 'Daily limit for free models reached' } }, { status: 429 }),
  )
  assert.equal(quota.exhausted(), true)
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
test('only exact reviewed readings can be offered while an answer is pending', () => {
  const all = readyGuide('Can you pull all commentary on 1 John 5:16?')
  assert.equal(all?.sources.length, 7)
  assert.equal(all?.links?.length, 7)
  assert.match(all!.answer, /Clement/)
  assert.match(readyGuide('ECF commentary on 1 John 5:16', 'ar')!.answer, /أمبروسيوس/)
  assert.equal(readyGuide('ECF commentary on 1 John 5:16', 'fr'), undefined)
  assert.equal(readyGuide('ECF commentary on John 5:16'), undefined)
  assert.equal(readyGuide('ECF commentary on 1 John 5:17'), undefined)
  assert.equal(readyGuide('Tell me about confession'), undefined)
})

test('fallback study guides distinguish numbered letters, include primary links and label coverage', () => {
  const guide = reading('Can you pull all commentary on 1 John 5:16?', [], false)
  assert(guide?.kind === 'Guide')
  assert.equal(guide.links?.length, 7)
  assert.equal(guide.sources.length, 7)
  assert.match(guide.sources[4], /Tadros .*p\. 54$/)
  assert.match(guide.sources[5], /Fekry .*p\. 54$/)
  assert.match(guide.sources[6], /Lamei .*p\. 30$/)
  assert.equal(guide.links?.filter((link) => link?.startsWith('https://drive.google.com/file/d/')).length, 3)
  assert.equal(reading('ECF commentary only on 1 John 5:16', [], false)?.sources.length, 4)
  const arabic = reading('كل التفاسير على رسالة يوحنا الأولى ٥:١٦', [], false)
  assert.equal(arabic?.sources.length, 7)
  assert.match(arabic!.answer, /تادرس/)
  const one = reading('Fr. Tadross on I John 5:16', [], false)
  assert.deepEqual(one?.sources, [guide.sources[4]])
  assert(!one?.answer.includes('Ambrose'))
  assert.equal(reading('Fr. Tadross on John 5:16', [], false), undefined)
  assert.match(guide.answer, /selection/)
  assert(!reading('ECF commentary on John 5:16', [], false)?.answer.includes('Ambrose'))
  const support = reading('Changing my confessor after a hurtful conversation', [], true)
  assert.match(support!.answer, /another priest/)
})
