import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dailyRequests, FreeQuota, retryDelay } from '../epignosis/availability.ts'
import { callBudget, takeSlot, type Purpose } from '../epignosis/budget.ts'
import { research } from '../epignosis/research.ts'
import { toolCaller } from '../epignosis/models.ts'

const model = {
  id: 'example/logic:free',
  name: 'Example',
  reasoning: true,
  structured: true,
  tools: true,
  menu: { default: 'max', choices: ['max', 'low'] },
}
const base = () => ({
  apiKey: 'test',
  signal: AbortSignal.timeout(10_000),
  model,
  reasoning: 'low',
  web: false,
  workflow: 'deep' as const,
  deep: true,
  planner: true,
  search: () => [{ source: 'Book', text: 'Study notes.' }],
})
const example = 'How should I understand the Nativity?'
const reply = (direct = true) =>
  Response.json({
    model: model.id,
    usage: { cost: 0 },
    choices: [
      {
        finish_reason: 'stop',
        message: {
          content: direct
            ? 'Welcome.'
            : JSON.stringify({ paragraphs: [{ text: 'The Incarnation.', citations: [1] }] }),
        },
      },
    ],
  })
const keyResponse = (remaining: number) => ({
  data: {
    free_model_daily_requests: { limit: 50, used: 50 - remaining, remaining },
    label: 'unneeded',
    limit_remaining: 100,
    rate_limit: { requests: 999 },
  },
})

test('free usage reads only consistent daily request counts', () => {
  assert.deepEqual(dailyRequests(keyResponse(0)), { limit: 50, used: 50, remaining: 0 })
  assert.deepEqual(dailyRequests(keyResponse(44)), { limit: 50, used: 6, remaining: 44 })
  for (const counts of [
    undefined,
    null,
    { limit: 0, remaining: 0, used: 0 },
    { limit: '50', used: 50, remaining: 0 },
    { limit: 50, used: -1, remaining: 51 },
    { limit: 50, used: 4, remaining: 0 },
    { limit: 10, used: 1.5, remaining: 8.5 },
  ]) {
    assert.equal(
      dailyRequests({ data: { free_model_daily_requests: counts, limit_remaining: 0 } }),
      undefined,
    )
  }
})

test('concurrent checks share one nonredirectable lookup and skip the planner for the final call', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push(url)
    assert.equal(init.redirect, 'error')
    if (url.endsWith('/key')) {
      assert.equal(init.body, undefined)
      assert.equal(init.cache, 'no-store')
      return Response.json(keyResponse(1))
    }
    assert(!JSON.parse(String(init.body)).tools)
    return reply(false)
  })
  const quota = new FreeQuota('mock')
  const permits = await Promise.all(Array.from({ length: 18 }, () => quota.available(true)))
  assert(permits.every((p) => !p))
  assert.equal(await quota.available(false), true)
  const response = await research(example, [], { ...base(), quota })
  assert.deepEqual(response.result?.sources, ['Book'])
  assert.deepEqual(calls, [
    'https://openrouter.ai/api/v1/key',
    'https://openrouter.ai/api/v1/chat/completions',
  ])
})

test('exhausted provider avoids planner and generation while preserving retrieval until midnight UTC', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-26T23:59:30Z') })
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url)
    return Response.json(keyResponse(calls.length === 1 ? 0 : 10))
  })
  const quota = new FreeQuota('mock')
  const issues: string[] = []
  const response = await research(example, [], { ...base(), quota, problem: (issue) => issues.push(issue) })
  assert.equal(response.passages.length, 1)
  assert.deepEqual(issues, ['provider_quota'])
  assert.equal(quota.exhausted(), true)
  assert.equal(calls.length, 1)
  t.mock.timers.tick(30_001)
  assert.equal(await quota.available(true), true)
  assert.deepEqual(calls, Array(2).fill('https://openrouter.ai/api/v1/key'))
})

test('failed usage metadata stays unknown and cannot disable a healthy endpoint', async (t) => {
  let lookups = 0
  t.mock.method(globalThis, 'fetch', async () => {
    lookups++
    throw Error('unavailable')
  })
  const quota = new FreeQuota('test')
  assert.equal(await quota.available(true), true)
  assert.equal(await quota.available(false), true)
  assert.equal(lookups, 1)
  assert.equal(quota.exhausted(), false)
})

test('the last local slot is reserved for actual answers, including around daily and minute rollover', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-26T23:58:05Z') })
  const budget = callBudget({ DAILY_AI_LIMIT: '21' })
  const attempts = await Promise.all(Array.from({ length: 42 }, () => budget('planner')))
  assert.equal(attempts.filter((s) => s === 'allow').length, 19)
  assert.equal(await budget('answer'), 'allow')
  assert.equal(await budget('answer'), 'busy')
  t.mock.timers.tick(60_000)
  assert.equal(await budget('planner'), 'daily')
  assert.equal(await budget('answer'), 'allow')
  assert.equal(await budget('answer'), 'daily')
  t.mock.timers.tick(60_000)
  assert.equal(await budget('planner'), 'allow')
  assert.equal(await callBudget({ DAILY_AI_LIMIT: '0' })('answer'), 'daily')
  assert.throws(() => callBudget({ DAILY_AI_LIMIT: '1.5' }), /daily limit/)
})

test('a failed database reservation cannot become an independent local allowance', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('unavailable')
  })
  const budget = callBudget({ DIAGNOSTICS_DATABASE_URL: 'postgresql://synthetic:test@testing.invalid/test' })
  assert.equal(await budget('answer'), 'offline')
  assert.equal(mock.mock.callCount(), 1)
  const take = (calls: number, limit: number) =>
    takeSlot(
      async (query) => (query.join(' ').includes('INSERT INTO') ? [] : [{ calls: String(calls) }]),
      limit,
      20,
    )
  assert.equal(await take(20, 200), 'busy')
  assert.equal(await take(200, 200), 'daily')
})

test('existing provider traffic counts once and a stale usage check cannot restore spent slots', async () => {
  const budget = callBudget({ DAILY_AI_LIMIT: '200' })
  const counts = { limit: 50, used: 48 }
  assert.equal(await budget('planner', counts), 'allow')
  assert.equal(await budget('planner', counts), 'daily')
  assert.equal(await budget('answer', counts), 'allow')
  assert.equal(await budget('answer', counts), 'daily')
  assert.equal(await budget('answer', { limit: 50, used: 1 }), 'daily')
  assert.equal(await budget('answer', { limit: 1000, used: 100 }), 'allow')
  assert.equal(await budget('answer', { limit: 1000, used: 200 }), 'daily')
})

test('planner fallback uses the selected effort only on the selected model and counts each attempt', async (t) => {
  const order: Purpose[] = []
  const requests: { model: string; reasoning?: object }[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body))
    requests.push(data)
    if (data.model === toolCaller) return new Response(null, { status: 429 })
    if (data.tools)
      return Response.json({
        model: model.id,
        usage: { cost: 0 },
        choices: [{ message: { content: 'DIRECT' } }],
      })
    return reply()
  })
  const result = await research(example, [], {
    ...base(),
    reserve: async (p) => {
      order.push(p)
      return true
    },
  })
  assert.deepEqual(order, ['planner', 'planner', 'answer'])
  assert.deepEqual(
    requests.map((r) => r.reasoning),
    [undefined, { effort: 'low', exclude: true }, { effort: 'low', exclude: true }],
  )
  assert.equal(result.result?.answer, 'Welcome.')
})

test('a retry must reserve another slot and must respect date headers and explicit vetoes', async (t) => {
  const now = Date.parse('2026-12-26T12:00:00Z')
  const delay = (headers: Record<string, string>) =>
    retryDelay(new Response(null, { status: 429, headers }), now)
  assert.equal(delay({ 'retry-after': '4' }), 4000)
  assert.equal(delay({ 'retry-after': new Date(now + 2000).toUTCString() }), 2000)
  assert.equal(delay({ 'x-ratelimit-reset': String(now + 1400) }), 1400)
  assert.equal(delay({ 'x-ratelimit-reset': String((now + 1000) / 1000) }), 1000)
  assert.equal(delay({ 'retry-after': '90', 'x-ratelimit-reset': String(now + 1000) }), undefined)
  assert.equal(delay({ 'retry-after': '1', 'x-should-retry': 'false' }), undefined)
  assert.equal(delay({ 'retry-after': '-2' }), undefined)
  const mock = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(null, { status: 429, headers: { 'retry-after': '0' } }),
  )
  let count = 0
  const issues: string[] = []
  await research('Hello', [], { ...base(), reserve: () => ++count === 1, problem: (i) => issues.push(i) })
  assert.equal(count, 2)
  assert.equal(mock.mock.callCount(), 1)
  assert.deepEqual(issues, ['app_quota'])
})

test('auth errors, long waits and retry vetoes never trigger a second synthesis', async (t) => {
  for (const status of [401, 402, 403, 429, 503, 500]) {
    const mock = t.mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response(null, {
          status,
          headers: status === 500 ? { 'x-should-retry': 'false' } : { 'retry-after': '60' },
        }),
    )
    const result = await research('Hello', [], base())
    assert.equal(mock.mock.callCount(), 1)
    assert(!result.tools.includes('Retried in CopticGPT'))
    mock.mock.restore()
  }
})
