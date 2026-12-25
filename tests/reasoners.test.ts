import { test } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createApp } from '../epignosis/api.ts'
import { freeCatalog, paidMenus } from '../epignosis/models.ts'
import { completeWithProvider, connectProvider, connectReasoner, resetProvider } from '../web/src/provider.ts'
import { paidReasoners, reasoningOptions, modelCost, openRouterEndpoint } from '../web/src/reasoners.ts'
import { menuFromCard, reasoningRequest } from '../web/src/reasoning.ts'

const flash = paidReasoners[0]
const choices = ['max', 'high', 'low', 'none']
const card = { mandatory: false, supported_efforts: choices, default_effort: 'high', default_enabled: true }
const menu = menuFromCard(card)!
const key = 'a-mocked-paid-credential'
const mockFree = {
  id: 'test/free:free',
  name: 'Test',
  architecture: { input_modalities: ['text'], output_modalities: ['text'] },
  pricing: { prompt: '0', completion: '0' },
  supported_parameters: ['reasoning', 'reasoning_effort'],
  reasoning: card,
}
const rows = [
  mockFree,
  { ...mockFree, id: flash.id, pricing: { prompt: '0.00000002', completion: '0.0000001' } },
]
test('model cards govern levels including unavailable, switch-only and mandatory reasoning', () => {
  assert.deepEqual(menu, { choices, default: 'high' })
  assert.equal(menuFromCard(undefined), undefined)
  assert.equal(menuFromCard({ mandatory: true }), undefined)
  assert.deepEqual(menuFromCard({ ...card, mandatory: true })?.choices, ['max', 'high', 'low'])
  assert.equal(menuFromCard({ ...card, default_enabled: false })?.default, 'none')
  const toggle = menuFromCard({ mandatory: false })
  assert.deepEqual(toggle?.choices, ['on', 'off'])
  assert.equal(reasoningRequest(toggle), undefined)
  assert.deepEqual(reasoningRequest(toggle, 'off'), { enabled: false, exclude: true })
  assert.deepEqual(reasoningRequest(toggle, 'on'), { enabled: true, exclude: true })
  assert.throws(() => reasoningRequest(toggle, 'minimal'))
  assert.throws(() => reasoningRequest(menu, 'medium'))
  assert.throws(() => reasoningRequest(undefined, 'max'))
  assert.deepEqual(paidMenus(rows), { [flash.id]: menu })
  assert.deepEqual(
    freeCatalog(rows).map((m) => m.id),
    ['openrouter/free', mockFree.id],
  )
  assert.deepEqual(freeCatalog(rows)[1].menu, menu)
})
test('listed paid routes enforce token rates and carry no reply length cap', () => {
  assert.equal(flash.id, 'deepseek/deepseek-v4.1-flash-1214')
  assert.ok(Math.abs(112500 * modelCost(flash, 4500, 600) - 16.875) < 0.00001)
  assert.ok(112500 * modelCost(flash, 4500, 4000) > 50)
  assert.equal(new Set(paidReasoners.map((m) => m.id)).size, paidReasoners.length)
  for (const preset of paidReasoners) {
    const options = reasoningOptions(preset, true)
    assert.deepEqual(options.provider.only, preset.providers)
    assert(options.provider.require_parameters)
    assert.deepEqual(options.provider.max_price, {
      prompt: preset.prompt,
      completion: preset.completion,
      request: 0,
    })
    assert.equal(options.response_format?.type, 'json_object')
    assert(!('max_tokens' in options || 'max_completion_tokens' in options))
    if (preset.providers[0].endsWith('/zdr')) assert.equal(options.provider.zdr, true)
    if (preset.id === 'openai/gpt-6-luna') assert.equal(options.service_tier, 'flex')
  }
})
test('paid keys are scoped to approved OpenRouter presets and return only validated usage', async (t) => {
  t.after(resetProvider)
  connectProvider({ endpoint: openRouterEndpoint, model: flash.id, protocol: 'chat' }, key)
  assert.throws(() => connectReasoner(flash.id))
  assert.throws(() => connectReasoner('unknown', key))
  const a = connectReasoner(flash.id, key)
  const b = connectReasoner(flash.id)
  assert.notEqual(a.id, b.id)
  let requests = 0
  let status = 200
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests++
    const body = JSON.parse(String(init.body))
    assert.equal(url, openRouterEndpoint)
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer ' + key)
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    assert.equal(body.model, flash.id)
    assert.deepEqual(body.reasoning, { effort: 'max', exclude: true })
    assert(!('max_tokens' in body || 'max_completion_tokens' in body))
    assert(!String(init.body).includes(key))
    if (status !== 200) return new Response(null, { status })
    return Response.json({
      model: flash.id,
      usage: {
        prompt_tokens: 400,
        completion_tokens: 50,
        cost: 0.000013,
        completion_tokens_details: { reasoning_tokens: 13 },
        internal: key,
      },
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: '{"paragraphs":[{"text":"A short summary.","citations":[1]}]}',
            reasoning: 'private',
          },
        },
      ],
    })
  })
  const prepared = {
    kind: 'Search' as const,
    question: 'When is the Sixth Hour?',
    answer: '',
    sources: ['A'],
    readings: [{ source: 'A', text: 'Study note', url: 'https://example.org/page' }],
    debug: { elapsed: 2, steps: [], model: 'custom' },
  }
  const payload = {
    history: [],
    workflow: 'ai',
    replyLanguage: '',
    consent: 'custom/' + b.id + '/guides/agent/allow-retention',
    menu,
    reasoning: 'max',
  }
  const run = () => completeWithProvider(prepared, payload, new AbortController().signal)
  await assert.rejects(
    completeWithProvider(prepared, { ...payload, reasoning: 'medium' }, new AbortController().signal),
  )
  const skipped = await completeWithProvider(
    { ...prepared, readings: [] },
    payload,
    new AbortController().signal,
  )
  assert.match(skipped.answer, /No paid request/)
  assert.equal(requests, 0)
  const result = await run()
  assert.equal(result.model, flash.id)
  assert.equal(result.debug?.effort, 'max')
  assert.deepEqual(result.debug?.usage, { input: 400, output: 50, reasoning: 13, cost: 0.000013 })
  assert.equal(result.answer, 'A short summary. [1]')
  assert(!JSON.stringify(result).includes(key))
  assert(!JSON.stringify(result).includes('private'))
  assert.equal(requests, 1)
  status = 402
  await assert.rejects(run(), /balance/)
  assert.equal(requests, 2)
  resetProvider()
  await assert.rejects(run(), /provider changed/)
  assert.throws(() => connectReasoner(flash.id))
})
test('only Dev receives paid menus and the shared server rejects paid IDs and invalid effort', async (t) => {
  const localFetch = fetch
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/models')
    return Response.json({ data: rows })
  })
  for (const stage of ['dev', 'tester', 'production']) {
    const server = createApp({
      OPENROUTER_API_KEY: 'mock',
      COPTIC_STAGE: stage === 'tester' ? 'tester' : 'dev',
      VERCEL_ENV: stage === 'production' ? 'production' : 'preview',
      DAILY_AI_LIMIT: '0',
    }).listen(0, '127.0.0.1')
    t.after(() => {
      server.close()
    })
    await once(server, 'listening')
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    const base = 'http://127.0.0.1:' + address.port + '/api/'
    const status = await (await localFetch(base + 'status')).json()
    assert.equal(status.stage, stage)
    assert.deepEqual(status.paidMenus, stage === 'dev' ? { [flash.id]: menu } : undefined)
    assert(!status.models.some((m: { id: string }) => m.id === flash.id))
    const ask = (model: string, reasoning?: unknown) =>
      localFetch(base + 'ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          question: 'When is the Sixth Hour?',
          mode: 'ai',
          workflow: 'ai',
          deep: false,
          agent: true,
          consent: model + '/guides/agent/allow-retention',
          reasoning,
        }),
      })
    assert.equal((await ask(flash.id)).status, 400)
    for (const level of ['medium', true, {}, 123]) assert.equal((await ask(mockFree.id, level)).status, 400)
    assert.equal((await ask(mockFree.id, 'max')).status, 429)
    const own = await ask('custom')
    assert.equal(own.status, 200)
    assert.ok((await own.json()).readings.length)
  }
})
