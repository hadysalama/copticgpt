import { test } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createApp } from '../epignosis/api.ts'
import {
  connectProvider,
  endpointFor,
  completeWithProvider,
  resetProvider,
  type Protocol,
} from '../web/src/provider.ts'
import { basePrompt } from '../web/src/prompt.ts'

const endpoint = 'https://model.example/v1/chat/completions'
const model = 'model/v1'
const key = 'demo-for-unit-testing'
const question = 'When is the Sixth Hour?'
const mockText = '{"paragraphs":[{"text":"It is around noon.","citations":[1]}]}'
test('a provider endpoint cannot contain credentials, query, fragment or a non-HTTPS scheme', () => {
  for (const url of [
    'http://example.org',
    'https://user@example.org',
    'https://example.org/?key=value',
    'https://example.org/#fragment',
    'file:///etc/hosts',
  ]) {
    assert.throws(() => endpointFor({ model, endpoint: url, protocol: 'chat' }))
  }
  assert.throws(() => connectProvider({ model, endpoint: endpoint + '/' + key, protocol: 'chat' }, key))
})
test('custom provider uses only the chosen endpoint, with no stored key or hidden readings on a turn', async (t) => {
  let count = 0
  const data: Record<Protocol, unknown> = {
    chat: { choices: [{ message: { content: mockText } }] },
    gemini: { candidates: [{ content: { parts: [{ text: mockText }] } }] },
    messages: { content: [{ type: 'text', text: mockText }] },
    responses: { output: [{ type: 'message', content: [{ type: 'output_text', text: mockText }] }] },
  }
  let selected: Protocol = 'chat'
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert(url.startsWith(endpoint))
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    assert(!String(init.body).includes(key))
    assert(!/max_tokens|max_output_tokens|maxOutputTokens|max_completion_tokens/.test(String(init.body)))
    assert(String(init.body).includes(basePrompt.slice(0, 32)))
    assert(JSON.stringify(init.headers).includes(key))
    count++
    return Response.json(data[selected])
  })
  t.after(resetProvider)
  const input = {
    kind: 'Search' as const,
    question,
    answer: '',
    sources: [],
    readings: [{ text: 'Original text', source: 'Guide' }],
  }
  for (selected of Object.keys(data) as Protocol[]) {
    const config = connectProvider({ model, endpoint, protocol: selected }, key)
    const consent = {
      workflow: 'agent',
      history: [],
      consent: 'custom/' + config.id + '/guides/agent/allow-retention',
      replyLanguage: '',
    }
    const answer = await completeWithProvider(input, consent, new AbortController().signal)
    assert.deepEqual(answer.sources, ['Guide'])
    assert(!JSON.stringify(answer).includes(key))
    assert(!('readings' in answer))
    resetProvider()
    await assert.rejects(() => completeWithProvider(input, consent, new AbortController().signal))
  }
  assert.equal(count, 4)
})
test('a provider answering in the wrong script does not trigger a second paid request', async (t) => {
  const config = connectProvider({ model, endpoint, protocol: 'chat' }, key)
  t.after(resetProvider)
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    calls++
    return Response.json({ choices: [{ message: { content: mockText } }] })
  })
  await assert.rejects(
    completeWithProvider(
      { kind: 'Search', question, answer: '', sources: [], readings: [{ text: 'A note.', source: 'Guide' }] },
      {
        consent: 'custom/' + config.id + '/guides/agent/allow-retention',
        history: [],
        workflow: 'ai',
        replyLanguage: 'ar',
      },
      new AbortController().signal,
    ),
    /different writing system/,
  )
  assert.equal(calls, 1)
})
test('Epignosis custom retrieval works without OpenRouter and never proxies provider credentials', async (t) => {
  const real = globalThis.fetch
  const server = createApp({}).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address === 'object')
  const origin = 'http://127.0.0.1:' + address.port
  const outside: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    outside.push(url)
    throw Error('unexpected provider call')
  })
  const ask = (extra: object) =>
    real(origin + '/api/ask', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        mode: 'ai',
        agent: true,
        workflow: 'ai',
        deep: false,
        model: 'custom',
        consent: 'custom/guides/agent/allow-retention',
        ...extra,
      }),
    })
  const result = await ask({})
  assert.equal(result.status, 200)
  const turn = await result.json()
  assert(turn.readings.some((v: { source: string }) => v.source.includes('Sixth Hour')))
  assert.equal((await ask({ web: true })).status, 403)
  assert.equal((await ask({ workflow: 'offline' })).status, 400)
  assert.equal((await ask({ workflow: 'deep' })).status, 400)
  assert.deepEqual(outside, [])
})

test('Anthropic uses the selected model’s advertised ceiling for its required field', async (t) => {
  const config = connectProvider(
    { model: 'test-model', endpoint: 'https://api.anthropic.com/v1/messages', protocol: 'messages' },
    key,
  )
  t.after(resetProvider)
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    urls.push(url)
    assert.equal(init.redirect, 'error')
    if (!init.body) return Response.json({ max_tokens: 123456 })
    assert.equal(JSON.parse(String(init.body)).max_tokens, 123456)
    return Response.json({ content: [{ type: 'text', text: 'Hello' }] })
  })
  await completeWithProvider(
    { kind: 'Search', question: 'Hi', answer: '', sources: [], readings: [] },
    {
      workflow: 'ai',
      history: [],
      consent: 'custom/' + config.id + '/guides/agent/allow-retention',
      replyLanguage: '',
    },
    new AbortController().signal,
  )
  assert.deepEqual(urls, [
    'https://api.anthropic.com/v1/models/test-model',
    'https://api.anthropic.com/v1/messages',
  ])
})
