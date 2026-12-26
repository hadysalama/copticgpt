import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { Pinecone } from '@pinecone-database/pinecone'
import { createApp } from '../epignosis/api.ts'
import { reading } from '../epignosis/reading.ts'
import { research } from '../epignosis/research.ts'
import { intent, publicPrompt } from '../epignosis/routing.ts'
import { confessionSupport } from '../web/src/library.ts'
import { studyRequest } from '../web/src/offlineStudy.ts'

const sensitive = [
  'My current father of confession was very rude to me today. Can I change?',
  'Can I change confessors? Mine is harsh.',
  'Switching confessors after a hurtful conversation with Abouna Sample today.',
  'I want to switch Father of Confessions. Mine is very mean and rude to me. What should I do?',
  'ممكن أغيّر أب اعترافي اليوم؟',
  'عايز أغيّر أب إعترافى. بيزعقلي.',
  'أبي الروحي يعاملني بقسوة، ماذا أفعل؟',
]

test('personal confessor questions skip planning, web and index and have a saved answer offline', async (t) => {
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    calls.push(body.tools ? 'planner' : url)
    // A failed model must still leave a relevant guide in the right language.
    return Response.json({ error: { message: 'Provider busy' } }, { status: 429 })
  })
  for (const question of sensitive) {
    const before = calls.length
    const result = await research(question, [], {
      apiKey: 'fake',
      model: { id: 'test:free', name: 'mock', reasoning: false, structured: false, tools: true },
      signal: AbortSignal.timeout(5000),
      workflow: 'deep',
      deep: true,
      planner: true,
      web: true,
      search: () => {
        calls.push('index')
        return []
      },
    })
    assert.equal(result.direct, true, question)
    assert.deepEqual(calls.slice(before), ['https://openrouter.ai/api/v1/chat/completions'])
    const guide = reading(question, [], result.direct)
    assert.match(guide!.answer, /\p{Script=Arabic}/u.test(question) ? /كاهن آخر/ : /another priest/)
    assert.equal(guide?.links?.length, 1)
    const offline = await studyRequest(question, false)
    assert.equal(offline.turn?.answer, guide?.answer)
    assert.equal(calls.length, before + 1)
  }
  assert.match(reading(sensitive[0], [], true, 'ar')!.answer, /كاهن آخر/)
  assert.match(reading(sensitive[4], [], true, 'en')!.answer, /another priest/)
})

test('only public topics reach the index on a personal request for sources', async (t) => {
  const searches: string[] = []
  const network = t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  for (const question of [
    'Can I switch confessors? Abouna Example upset me today. Give me official sources.',
    'هل يجوز أن أغير أب اعترافي؟ اسمي مثال.',
  ]) {
    const result = await research(question, [], {
      apiKey: 'fake',
      model: { id: 'test:free', name: 'mock', reasoning: false, structured: false },
      signal: AbortSignal.timeout(5000),
      retrieveOnly: true,
      workflow: 'deep',
      deep: true,
      planner: true,
      web: true,
      search: (query) => {
        searches.push(query)
        return []
      },
    })
    assert.equal(result.direct, false)
    assert.equal(reading(question, [], result.direct)?.kind, 'Guide')
  }
  assert.deepEqual(searches, Array(2).fill('Coptic Orthodox guidance on changing a spiritual father'))
  assert.equal(network.mock.callCount(), 0)
})

test('definitions and comparisons are distinct from changing confessors', () => {
  for (const question of [
    'What does Father of Confession mean?',
    'What does spiritual father mean?',
    'How is a spiritual father different from a confessor?',
    'What does Maximus the Confessor mean by this?',
    'ما معنى الأب الروحي؟',
    'ما معنى أب الاعتراف؟',
  ]) {
    assert.equal(intent(question).personal, false, question)
    assert.equal(confessionSupport(question), undefined, question)
  }
  const other = 'My current confessor suggested that I change my routine.'
  assert.equal(intent(other).personal, true)
  assert.equal(confessionSupport(other), undefined)
})

test('legacy /ask keeps personal details out of both search and AI index queries', async (t) => {
  const searches: string[] = []
  t.mock.method(Pinecone.prototype, 'index', () => ({
    documents: {
      search: async ({ scoreBy }: { scoreBy: { query: string }[] }) => {
        searches.push(scoreBy[1].query)
        return { matches: [] }
      },
    },
  }))
  const request = globalThis.fetch
  const calls: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === 'https://openrouter.ai/api/v1/models') return Response.json({ data: [] })
    calls.push(url)
    return Response.json({
      model: 'test:free',
      usage: { cost: 0 },
      choices: [{ finish_reason: 'stop', message: { content: 'I hear you.' } }],
    })
  })
  const app = createApp({
    PINECONE_INDEX: 'synthetic',
    PINECONE_NAMESPACE: 'test',
    PINECONE_API_KEY: 'fake',
    OPENROUTER_API_KEY: 'fake',
  })
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.close()
  })
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const origin = 'http://127.0.0.1:' + address.port
  async function ask(mode: 'search' | 'ai', question: string) {
    const response = await request(origin + '/api/ask', {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode,
        question,
        model: 'openrouter/free',
        consent: mode === 'search' ? 'search/pinecone' : 'openrouter/free/pinecone/zdr',
      }),
    })
    assert.equal(response.status, 200)
    return response.json()
  }
  const saved = await ask('ai', sensitive[0])
  assert.equal(saved.kind, 'Guide')
  assert.equal(saved.answer, confessionSupport(sensitive[0])?.answer)
  assert.deepEqual(calls, [])
  assert.deepEqual(searches, [])
  await ask('search', sensitive[1])
  await ask('search', 'My current confessor asked me to read 1 John 5:16 today.')
  await ask('search', 'Read about fasting')
  await ask('ai', 'Can I change confessors? Please show official sources.')
  const publicTopic = 'Coptic Orthodox guidance on changing a spiritual father'
  assert.deepEqual(searches, [publicTopic, '1 John 5:16', 'Read about fasting', publicTopic])
  assert(calls.every((url) => url === 'https://openrouter.ai/api/v1/chat/completions'))
})

test('free NVIDIA and automatic routes use a generic topic and omit private prior turns', async (t) => {
  const sent: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    sent.push(String(init.body))
    const body = JSON.parse(String(init.body))
    return Response.json({
      model: body.model,
      usage: { cost: 0 },
      choices: [{ finish_reason: 'stop', message: { content: 'Take time to grieve and ask for support.' } }],
    })
  })
  const history = [{ kind: 'AI' as const, question: sensitive[0], answer: 'private history', sources: [] }]
  for (const id of ['nvidia/nemotron-3.5-super-vl:free', 'openrouter/free']) {
    for (const question of ['I am grieving for Example Name.', 'Hello']) {
      await research(question, history, {
        apiKey: 'test',
        model: { id, name: 'Free', reasoning: true, structured: false },
        planner: true,
        deep: true,
        web: true,
        signal: AbortSignal.timeout(5000),
      })
    }
    assert.equal(publicPrompt(id, sensitive[4], []).language, 'ar')
    assert.match(publicPrompt(id, sensitive[1], [], '1 John 5:16').question, /1 John 5:16/)
  }
  assert.equal(sent.length, 4)
  assert(sent.every((text) => !/Example Name|private history|very rude to me/.test(text)))
  assert(sent[0].includes('comfort in grief'))
})
