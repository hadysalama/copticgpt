import { freeCatalog } from '../epignosis/models.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { mkdtemp, writeFile, rm, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createApp } from '../epignosis/api.ts'
import {
  copiedText,
  citedAnswer,
  longQuotation,
  writingSystem,
  languageName,
  messages,
  reason,
} from '../epignosis/answers.ts'
import { library, selectPassages } from '../epignosis/pinecone.ts'
import { chunks, extract } from '../scripts/documents.ts'
import { groupPassages } from '../scripts/groups.ts'
import { localAnswer } from '../web/src/library.ts'
import { tokens } from '../epignosis/terms.ts'

test('local guides recognize verse boundaries and leave unrelated questions unanswered', () => {
  assert.equal(localAnswer('John 1:14').kind, 'Guide')
  assert.equal(localAnswer('John 1:15').kind, 'Help')
  assert.equal(localAnswer('Why is the sky blue?').kind, 'Help')
})

test('credential-like files and links are rejected before reading', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'epi-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const fake = join(root, 'key.txt')
  await writeFile(fake, 'synthetic')
  await symlink(fake, join(root, 'book.txt'))
  await assert.rejects(extract(fake), /excluded/)
  await assert.rejects(extract(join(root, 'book.txt')), /excluded/)
})
test('grouping is deterministic, content-addressed, and keeps page boundaries', () => {
  const pages = ['First page.', '', 'A burning bush on the mountain.', ...Array(4).fill('A final passage.')]
  const build = (p: string[]) => groupPassages('Exodus', chunks('Exodus', p))
  const docs = build(pages)
  assert.equal(docs.length, 2)
  assert.deepEqual(docs, build(pages))
  assert.notEqual(docs[0]._id, build(['Revised', ...pages.slice(1)])[0]._id)
  const hits = selectPassages('burning bush', [...docs, ...docs])
  assert.deepEqual(hits, [{ source: 'Exodus · p. 3', text: pages[2] }])
  assert.equal(selectPassages('unrelated', docs).length, 0)
  assert.equal(selectPassages('bush', [{ ...docs[0], locations: 'invalid' }]).length, 0)
})
test('cross-language matches survive without shared tokens, Arabic numerals and marks normalize', () => {
  const [hit] = groupPassages('Book', chunks('Book', ['Pray for peace.']))
  const hits = selectPassages('السلام', [{ ...hit, _clauses: [null, { rank: 1, score: 0.9 }] }])
  assert.equal(hits[0].text, 'Pray for peace.')
  assert.deepEqual(tokens('السَّلَام ٢٤'), ['السلام', '24'])
  assert.equal(writingSystem('لماذا خلع موسى نعليه؟'), 'Arabic')
  assert.equal(writingSystem('What does the word سلام mean?'), 'Latin')
  assert.throws(() =>
    library({ PINECONE_INDEX: 'test', PINECONE_API_KEY: 'fake', PINECONE_NAMESPACE: '__default__' }),
  )
})
test('citation validation removes ungrounded paragraphs and rejects unknown sources', () => {
  const readings = [
    { source: 'Book A', text: 'Some reading' },
    { source: 'Book B', text: 'Other reading' },
  ]
  const answer = JSON.stringify({
    paragraphs: [
      { text: 'A claim.', citations: [2, 2] },
      { text: 'Missing.', citations: [] },
    ],
  })
  assert.deepEqual(citedAnswer(answer, readings), { answer: 'A claim. [1]', sources: ['Book B'] })
  const empty = { text: '[1] [sources: 1]', citations: [1] }
  assert.deepEqual(citedAnswer(JSON.stringify({ paragraphs: [empty] }), readings).sources, [])
  const mixed = JSON.stringify({ paragraphs: [empty, { text: 'Claim [2]', citations: [2] }] })
  assert.deepEqual(citedAnswer(mixed, readings), { answer: 'Claim [1]', sources: ['Book B'] })
  assert.throws(() => citedAnswer(answer, []), /Unknown source/)
  const prompt = messages('لماذا؟', [], readings)
  assert.match(JSON.parse(prompt.at(-1)!.content).responseLanguage, /Arabic script/)
  assert.equal(languageName('fr'), 'French')
  assert.equal(languageName('cop'), 'Coptic')
  assert.equal(languageName('bad_input'), undefined)
  for (const q of ['¿Qué es la fe?', 'Comment prier le matin ?', 'როგორ ვილოცო?', '平安とは何ですか？']) {
    assert.match(JSON.parse(messages(q, [], []).at(-1)!.content).responseLanguage, /current question/)
  }
  assert.equal(JSON.parse(messages('Why?', [], [], 'es').at(-1)!.content).responseLanguage, 'Spanish')
})
test('two short quotations separated by commentary do not force a rewrite', () => {
  const commentary = 'Here the author explains the difference between the terms.'
  assert(!longQuotation('"Life" and "death". ' + commentary + ' "Prayer" matters.'))
  assert(!longQuotation('“Life” ' + commentary + ' «Prayer»'))
  for (const [a, b] of [
    ['"', '"'],
    ['«', '»'],
    ['“', '”'],
    ['「', '」'],
  ]) {
    assert(!longQuotation(a + 'x'.repeat(44) + b))
    assert(longQuotation('"Short." ' + a + 'x'.repeat(45) + b))
  }
})
test('wrong-language responses are retried without expanding the reading list', async (t) => {
  const marks: string[] = []
  const seen: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    assert.equal(body.model, 'z-ai/glm-5.3:free')
    assert.equal(body.provider.zdr, true)
    assert.equal(body.provider.data_collection, 'deny')
    assert.deepEqual(body.provider.max_price, { prompt: 0, completion: 0, request: 0 })
    assert.equal(body.reasoning.effort, 'low')
    seen.push(JSON.parse(body.messages.at(-1).content).sources)
    const text = seen.length === 1 ? 'هذا مثال' : 'Here is an example.'
    const content = JSON.stringify({ paragraphs: [{ text, citations: [1] }] })
    return Response.json({
      model: body.model,
      usage: { cost: 0 },
      choices: [{ finish_reason: 'stop', message: { content } }],
    })
  })
  const reply = await reason('A test question?', [], [{ source: 'A', text: 'هذا مثال' }], {
    mark: (stage) => marks.push(stage),
    model: {
      id: 'z-ai/glm-5.3:free',
      name: 'GLM',
      reasoning: true,
      structured: true,
      menu: { choices: ['max', 'high', 'low'] },
    },
    reasoning: 'low',
    apiKey: 'fake',
    signal: AbortSignal.timeout(2000),
    deep: false,
  })
  assert.equal(reply.answer, 'Here is an example. [1]')
  assert.deepEqual(marks, ['rewrite_language'])
  assert.equal(seen.length, 2)
  assert.deepEqual(seen[0], seen[1])
})
test('a requested Arabic answer is checked for both direct and sourced replies', async (t) => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    const text = ++calls % 2 ? 'This answer is in English.' : 'هذا جواب باللغة العربية.'
    const content = body.response_format ? JSON.stringify({ paragraphs: [{ text, citations: [1] }] }) : text
    return Response.json({
      model: body.model,
      usage: { cost: 0 },
      choices: [{ finish_reason: 'stop', message: { content } }],
    })
  })
  for (const direct of [false, true]) {
    const answer = await reason('Hello', [], [{ source: 'A', text: 'A note.' }], {
      direct,
      replyLanguage: 'ar',
      model: { id: 'test:free', name: 'Test', reasoning: false, structured: true },
      apiKey: 'fake',
      signal: AbortSignal.timeout(2000),
      deep: false,
    })
    assert.match(answer.answer, /بالعربية|باللغة العربية/)
    assert.deepEqual(answer.sources, direct ? [] : ['A'])
  }
  assert.equal(calls, 4)
})
test('server enforces origin, size, consent and the per-process request budget before external calls', async (t) => {
  const realFetch = fetch
  t.mock.method(globalThis, 'fetch', (url: string, options: RequestInit) => {
    if (url === 'https://openrouter.ai/api/v1/models') return Promise.resolve(Response.json({ data: [] }))
    if (!url.startsWith('http://127.0.0.1:')) throw new Error('Unexpected external request')
    return realFetch(url, options)
  })
  const server = createApp({ OPENROUTER_API_KEY: 'fake', DAILY_AI_LIMIT: '0' }).listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port
  const ask = (body: object, origin = base) =>
    fetch(base + '/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', origin },
      body: JSON.stringify(body),
    })
  const status = await (await fetch(base + '/api/status')).json()
  assert.equal(status.name, 'Epignosis')
  assert.equal(status.searchable, false)
  const ai = { mode: 'ai', model: status.model, question: 'What is the Sixth Hour?' }
  assert.equal((await ask(ai, 'https://example.org')).status, 403)
  assert.equal((await ask({ ...ai, question: 'x'.repeat(1201) })).status, 400)
  assert.equal((await ask(ai)).status, 403)
  for (const model of ['z-ai/glm-5.3', 'unknown:free']) {
    assert.equal((await ask({ ...ai, model, consent: model + '/guides/zdr' })).status, 400)
  }
  assert.equal((await ask({ ...ai, consent: status.model + '/guides' })).status, 403)
  const web = { ...ai, agent: true, web: true }
  assert.equal((await ask({ ...web, consent: status.model + '/guides/agent/allow-retention' })).status, 403)
  assert.equal((await ask({ ...web, consent: status.model + '/guides/agent-web/zdr' })).status, 403)
  assert.equal(
    (await ask({ ...web, consent: status.model + '/guides/agent-web/allow-retention' })).status,
    429,
  )
  assert.equal((await ask({ ...ai, consent: status.model + '/guides/zdr' })).status, 429)
  assert.equal((await ask({ ...ai, consent: status.model + '/guides/allow-retention' })).status, 429)
  assert.equal((await ask({ ...ai, mode: 'search', consent: 'search/guides' })).status, 503)
  assert.equal((await (await ask({ ...ai, question: 'I want to hurt myself' })).json()).kind, 'Help')
})

test('the last shared AI slot survives tools, empty retrieval, saved commentary and BYOK', async (t) => {
  const app = createApp({ OPENROUTER_API_KEY: 'fake', DAILY_AI_LIMIT: '1' })
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port
  const request = globalThis.fetch
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url === 'https://openrouter.ai/api/v1/models') return Response.json({ data: [] })
    calls.push(url)
    const { model } = JSON.parse(String(init.body))
    return Response.json({
      model,
      usage: { cost: 0 },
      choices: [{ finish_reason: 'stop', message: { content: 'Welcome.' } }],
    })
  })
  const status = await (await request(origin + '/api/status')).json()
  const ask = (question: string, model = status.model, progress = false) =>
    request(origin + '/api/ask', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'ai',
        model,
        question,
        progress,
        deep: true,
        workflow: 'deep',
        agent: true,
        consent: model + '/guides/agent/allow-retention',
      }),
    })
  const tool = await (await ask('What does G3056 mean?')).json()
  assert.match(tool.answer, /Turn on Web/)
  assert.equal(tool.kind, 'Search')
  const prompt = 'Can you pull all commentary on 1 John 5:16?'
  const custom = await (await ask(prompt, 'custom')).json()
  assert.equal(custom.readings.length, 7)
  assert.equal(custom.readings[0].url, 'https://www.newadvent.org/fathers/02102.htm')
  const saved = await (await ask(prompt)).json()
  assert.equal(saved.kind, 'Guide')
  assert.equal(saved.links.length, 7)
  assert.match(saved.answer, /Clement of Alexandria/)
  for (const [question, model, count] of [
    [prompt, status.model, 7],
    ['ECF commentary only on 1 John 5:16', status.model, 4],
    ['ECF commentary only on John 5:16', status.model, 0],
    [prompt, 'custom', 0],
  ] as const) {
    const response = await ask(question, model, true)
    assert.match(response.headers.get('content-type') ?? '', /ndjson/)
    const frames = (await response.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    assert.equal(frames.filter((entry) => entry.guide).length, count ? 1 : 0)
    assert.equal(frames.at(-1).result.requestId, frames[0].requestId)
    if (count) {
      const guide = frames[2].guide
      assert.equal(guide.kind, 'Guide')
      assert.equal(guide.question, question)
      assert.equal(guide.links.length, count)
      assert.equal(guide.sources.length, count)
      assert.equal(guide.model, undefined)
      assert.equal(guide.debug, undefined)
    }
  }
  assert.deepEqual(calls, [])
  const response = await (await ask('Hello')).json()
  assert.equal(response.answer, 'Welcome.')
  assert.equal((await ask('Hi')).status, 429)
  assert.equal((await ask('What does G3056 mean?')).status, 200)
  assert.deepEqual(calls, ['https://openrouter.ai/api/v1/chat/completions'])
})

test('catalog allows new free text models and filters extra, missing or nonzero costs', () => {
  const entry = {
    id: 'new/free-text:free',
    name: 'Example',
    architecture: { input_modalities: ['text'], output_modalities: ['text'] },
    pricing: { prompt: '0', completion: '0' },
  }
  const models = freeCatalog([
    entry,
    { ...entry, id: 'without-suffix' },
    { ...entry, id: 'paid:free', pricing: { ...entry.pricing, request: '0.1' } },
    { ...entry, id: 'hosted', pricing: { ...entry.pricing, prompt: '0.01' } },
    { ...entry, id: 'unknown', pricing: {} },
    { ...entry, id: 'image', architecture: { ...entry.architecture, output_modalities: ['image'] } },
  ])
  assert.deepEqual(
    models.map((m) => m.id),
    ['openrouter/free', entry.id, 'without-suffix'],
  )
})

test('long verbatim readings are detected in generated answers', () => {
  const readings = [{ source: 'Test', text: 'Private study material. '.repeat(8) }]
  assert.equal(copiedText('Here is the original. ' + readings[0].text, readings), true)
  assert.equal(copiedText('This is a short paraphrase.', readings), false)
})

test('explicit retention allows data collection only on a zero-price route', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const { provider, model } = JSON.parse(String(init.body))
    assert.equal(provider.zdr, false)
    assert.equal(provider.data_collection, 'allow')
    assert.deepEqual(provider.max_price, { prompt: 0, completion: 0, request: 0 })
    assert.equal(model, 'openrouter/free')
    return Response.json({
      model: 'example/test:free',
      usage: { cost: 0 },
      choices: [
        {
          finish_reason: 'stop',
          message: { content: '{"paragraphs":[{"text":"Sample answer.","citations":[1]}]}' },
        },
      ],
    })
  })
  const result = await reason('Test question?', [], [{ text: 'Some text', source: 'Sample' }], {
    model: freeCatalog([])[0],
    apiKey: 'fake',
    signal: AbortSignal.timeout(1000),
    deep: false,
    allowRetention: true,
  })
  assert.equal(result.answer, 'Sample answer. [1]')
})
