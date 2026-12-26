import type { Passage } from '../epignosis/pinecone.ts'
import { test } from 'node:test'
import { scriptureBooks } from '../epignosis/scripture.ts'
import assert from 'node:assert/strict'
import { parseVerse, references, passagesFromPages, asksForFathers } from '../epignosis/verses.ts'
import { research, sourceLinks } from '../epignosis/research.ts'
import { webPassages } from '../epignosis/web.ts'
import { recommendedModel, toolCaller } from '../epignosis/models.ts'

const question = 'Can you pull ECF commentary on 1 John 5:16?'
const options = {
  apiKey: 'fake',
  model: { id: recommendedModel, name: 'Model', reasoning: true, structured: true },
  deep: true,
  allowRetention: true,
  signal: AbortSignal.timeout(20000),
  planner: true,
  web: false,
}
function reply(citations: number[]) {
  return Response.json({
    model: recommendedModel,
    usage: { cost: 0 },
    choices: [
      {
        finish_reason: 'stop',
        message: {
          content: JSON.stringify({
            paragraphs: citations.length ? [{ text: 'The writers discuss intercession.', citations }] : [],
          }),
        },
      },
    ],
  })
}
function call(name: string, query: string) {
  return Response.json({
    model: toolCaller,
    usage: { cost: 0 },
    choices: [
      {
        message: {
          tool_calls: [{ function: { name, arguments: JSON.stringify({ query }) } }],
        },
      },
    ],
  })
}
test('the numbered letter has a distinct, page-level patristic record map', () => {
  for (const q of [question, 'I John 5:16', '1Jn 5.16', '1 John 5:16–17', '١ يوحنا ٥:١٦'])
    assert.equal(parseVerse(q)?.key, '1John.5.16')
  assert.equal(parseVerse('John 5:16')?.key, 'John.5.16')
  assert.equal(parseVerse('5:16'), undefined)
  assert(asksForFathers(question))
  const rows = references('1John.5.16')
  assert(rows.some(([, p, s]) => p === 337 && s === 'npnf210.iv.vi.ii.x'))
  assert(rows.some(([, p, s]) => p === 30 && s === 'npnf106.v.ii.xxii'))
  assert(references('Matt.5.3').length)
  const page = passagesFromPages(
    [['a', 30, 'npnf106.v.ii.xxii']],
    { a: { title: 'Augustine', locations: '["p. 29","p. 30"]', body: 'unrelated\nselected' } },
    question,
  )
  assert.equal(page[0].text, 'selected')
  assert.equal(page[0].url, 'https://ccel.org/ccel/schaff/npnf106/npnf106.v.ii.xxii.html')
})
test('an explicit ECF reference bypasses generic search and planner, with server-controlled links', async (t) => {
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(url)
    const body = JSON.parse(String(init.body))
    assert.equal(body.model, recommendedModel)
    assert.deepEqual(
      JSON.parse(body.messages.at(-1).content).sources.map((p: { source: string }) => p.source),
      ['Augustine', 'Ambrose'],
    )
    return reply([2, 1])
  })
  const state = await research(question, [], {
    ...options,
    fathers: async (key) => {
      assert.equal(key, '1John.5.16')
      return [
        { source: 'Augustine', text: 'Text A', url: 'https://ccel.org/a' },
        { source: 'Ambrose', text: 'Text B', url: 'https://ccel.org/b' },
      ]
    },
  })
  assert.deepEqual(requests, ['https://openrouter.ai/api/v1/chat/completions'])
  assert.deepEqual(sourceLinks(state.result!.sources, state.passages), [
    'https://ccel.org/b',
    'https://ccel.org/a',
  ])
})
test('a free planner call can refine library search but cannot enable the web', async (t) => {
  let next = 'search_library'
  const lookups: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions')
    const body = JSON.parse(String(init.body))
    if (body.model !== toolCaller) return reply([1])
    assert.equal(body.tool_choice, 'auto')
    assert.equal(body.messages.at(-1).content, 'How does baptism work?')
    assert(!body.tools.some((tool: { function: { name: string } }) => tool.function.name === 'search_web'))
    assert.deepEqual(body.provider.max_price, { prompt: 0, completion: 0, request: 0 })
    assert(body.provider.zdr)
    return call(next, 'Baptism')
  })
  for (next of ['search_library', 'search_web', 'get_url']) {
    const result = await research('How does baptism work?', [], {
      ...options,
      allowRetention: false,
      search: (q) => {
        lookups.push(q)
        return [{ source: 'Book', text: 'Notes' }]
      },
    })
    assert(result.result?.sources.length)
  }
  assert.deepEqual(lookups, ['Baptism', 'How does baptism work?', 'How does baptism work?'])
})
test('web results accept only matching HTTPS sources and reject lookalike domains and unsafe links', () => {
  const text = [
    'https://www.newadvent.org/fathers/34061.htm',
    'https://newadvent.org.example.org/fathers/',
    'javascript:alert(1)',
    'https://127.0.0.1/test',
    'https://evil@newadvent.org/fathers/',
  ]
    .map((url) => 'Title: Test\nURL: ' + url + '\nHighlights:\n' + 'a'.repeat(100))
    .join('\n')
  const response =
    'event: message\ndata: ' + JSON.stringify({ result: { content: [{ type: 'text', text }] } }) + '\n'
  const hits = webPassages(response, 'newadvent.org')
  assert.deepEqual(
    hits.map((p) => p.url),
    ['https://www.newadvent.org/fathers/34061.htm'],
  )
})
test('optional web research searches both named archives without sending history or readings', async (t) => {
  const queried: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.includes('openrouter.ai')) return reply([1, 2])
    const body = String(init.body)
    queried.push(body)
    const host = body.includes('newadvent.org') ? 'newadvent.org' : 'catenabible.com'
    return Response.json({
      result: {
        content: [
          {
            type: 'text',
            text:
              'Title: Commentary\nURL: https://' + host + '/fathers/example\nHighlights:\n' + 'b'.repeat(120),
          },
        ],
      },
    })
  })
  const result = await research(
    question,
    [{ kind: 'AI', answer: 'private answer', question: 'private history', sources: [] }],
    { ...options, web: true, search: () => [{ source: 'book', text: 'private passage' }] },
  )
  assert.equal(queried.length, 2)
  assert(queried.every((q) => !q.includes('private')))
  assert.equal(result.passages.filter((p) => p.url).length, 2)
})
test('tool-only provider outage falls back to the selected free model and retries empty evidence once', async (t) => {
  const requests: string[] = []
  const queries: string[] = []
  let writes = 0
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    requests.push(body.model)
    if (body.model === toolCaller) return new Response(null, { status: 429 })
    if (body.tools) {
      const fallback = await call('search_library', 'Nativity').json()
      fallback.model = recommendedModel
      return Response.json(fallback)
    }
    return reply(writes++ === 0 ? [] : [2])
  })
  const result = await research('What happened at the Nativity?', [], {
    ...options,
    model: { ...options.model, tools: true },
    search: (q) => {
      queries.push(q)
      return [{ source: q, text: 'Study notes.' }]
    },
  })
  assert.deepEqual(requests, [toolCaller, recommendedModel, recommendedModel, recommendedModel])
  assert.deepEqual(queries, ['Nativity', 'What happened at the Nativity?'])
  assert.deepEqual(result.result?.sources, ['What happened at the Nativity?'])
})
test('Deep fallback keeps the verified pages and shows evidence before either model request', async (t) => {
  const seen: string[] = []
  const efforts: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body))
    const sources = JSON.parse(data.messages.at(-1).content).sources
    assert.equal(seen[0], 'A,B')
    assert.deepEqual(
      sources.map((s: Passage) => s.source),
      ['A', 'B'],
    )
    efforts.push(data.reasoning.effort)
    return efforts.length === 1 ? new Response(null, { status: 503 }) : reply([1, 2])
  })
  const result = await research(question, [], {
    ...options,
    model: { ...options.model, menu: { choices: ['high', 'low'] } },
    reasoning: 'high',
    evidence: (ps) => seen.push(ps.map((p) => p.source).join(',')),
    fathers: async () => [
      { source: 'A', text: 'One' },
      { source: 'B', text: 'Two' },
    ],
  })
  assert.deepEqual(efforts, ['high', 'high'])
  assert.deepEqual(result.result?.sources, ['A', 'B'])
  assert(result.tools.includes('Retried in CopticGPT'))
})

test('quick answers use requested web search without an extra planner, including current questions', async (t) => {
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    requests.push(url)
    if (url.includes('exa.ai')) return Response.json({ result: { content: [] } })
    assert(!JSON.parse(String(init.body)).tools)
    return reply([1])
  })
  const state = await research('What is the latest teaching on baptism?', [], {
    ...options,
    deep: false,
    workflow: 'ai',
    web: true,
    search: () => [{ source: 'Library', text: 'A passage' }],
  })
  assert.equal(requests.length, 2)
  assert(requests[0].includes('exa.ai'))
  assert.deepEqual(state.result?.sources, ['Library'])
})
test('the preview leaves output length to the provider in every workflow', async (t) => {
  const budgets: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const payload = JSON.parse(String(init.body))
    assert(!('max_tokens' in payload))
    assert(!('max_completion_tokens' in payload))
    budgets.push(payload.reasoning)
    return reply([1])
  })
  for (const workflow of ['ai', 'agent', 'deep'] as const) {
    const state = await research(question, [], {
      ...options,
      workflow,
      deep: workflow === 'deep',
      fathers: async () => [
        { source: 'A', text: 'one' },
        { source: 'B', text: 'two' },
      ],
    })
    assert.equal(state.result?.sources[0], 'A')
  }
  // A model without a declared menu keeps its own native behavior in all modes.
  assert.deepEqual(budgets, [undefined, undefined, undefined])
})

test('personal support uses one direct answer with zero lookups, even with Web enabled', async (t) => {
  const events: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    events.push(body.tools ? 'planner' : url)
    assert(!body.response_format && !body.tools && !body.max_tokens)
    assert(body.messages[0].content.includes('another trusted priest'))
    return Response.json({
      model: recommendedModel,
      usage: { cost: 0 },
      choices: [
        { finish_reason: 'stop', message: { content: 'It can help to speak to another trusted priest.' } },
      ],
    })
  })
  for (const [workflow, prompt] of [
    ['ai', 'I want to change my father of confession. I felt dismissed. What should I do?'],
    ['agent', 'I feel hurt by my priest today. Can we talk?'],
    ['deep', 'My pastor said “please check this with the bishop” today. How should I respond?'],
  ] as const) {
    const state = await research(prompt, [], {
      ...options,
      workflow,
      deep: workflow === 'deep',
      web: true,
      search: () => {
        events.push('library')
        return []
      },
      fathers: async () => {
        events.push('fathers')
        return []
      },
    })
    assert(state.direct)
    assert.match(state.result!.answer, /another trusted priest/)
    assert.deepEqual(state.result!.sources, [])
  }
  assert.deepEqual(events, Array(3).fill('https://openrouter.ai/api/v1/chat/completions'))
})

test('personal requests for official guidance never send the story to search tools', async (t) => {
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    requests.push(url)
    return reply([])
  })
  const queries: string[] = []
  for (const q of [
    'Is it allowed to switch my confessor? My name is Example.',
    'I am switching spiritual father today. Are there official sources?',
    'أب اعترافي جرحني اليوم، هل توجد تعاليم كنسية؟',
  ]) {
    const before = queries.length
    const state = await research(q, [], {
      ...options,
      web: true,
      workflow: 'deep',
      search: (term) => {
        queries.push(term)
        return []
      },
    })
    assert.equal(state.direct, false)
    assert.equal(queries.length, before + 1)
    assert(!state.tools.some((tool) => tool.includes('Web')))
  }
  assert(requests.every((url) => url === 'https://openrouter.ai/api/v1/chat/completions'))
  assert(
    queries.every(
      (q) =>
        q === 'Coptic Orthodox guidance on changing a spiritual father' ||
        q === 'Coptic Orthodox pastoral care and spiritual guidance',
    ),
  )
})

test('deep research only asks again after empty paragraphs when it found new evidence', async (t) => {
  let generated = 0
  t.mock.method(globalThis, 'fetch', async () => {
    generated++
    return reply([])
  })
  const queries: string[] = []
  const search = (term: string) => {
    queries.push(term)
    return [{ source: 'Second', text: 'A separate excerpt.' }]
  }
  await research(question, [], { ...options, workflow: 'deep', search })
  assert.equal(queries.length, 1)
  assert.equal(generated, 1)
  await research(question, [], {
    ...options,
    workflow: 'deep',
    search,
    fathers: async () => [{ source: 'First', text: 'A patristic excerpt.' }],
  })
  assert.equal(queries.length, 2)
  assert.equal(generated, 3)
})

test('all commentary combines modern and patristic sources, with no extraneous planner or web calls', async (t) => {
  const events: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    events.push(url)
    const body = JSON.parse(String(init.body))
    assert(!body.tools)
    assert.deepEqual(
      JSON.parse(body.messages.at(-1).content).sources.map((s: Passage) => s.source),
      ['Malaty', 'Augustine', 'Ambrose'],
    )
    return reply([1, 2, 3])
  })
  const state = await research('Can you pull all commentary on 1 John 5:16?', [], {
    ...options,
    workflow: 'deep',
    web: true,
    comparison: async (requests) => {
      events.push('modern ' + requests.length)
      return [{ source: 'Malaty', text: 'Reading' }]
    },
    fathers: async (key) => {
      events.push(key)
      return [
        { source: 'Augustine', text: 'One' },
        { source: 'Ambrose', text: 'Two' },
      ]
    },
    search: () => {
      events.push('generic')
      return []
    },
  })
  assert.deepEqual(state.result?.sources, ['Malaty', 'Augustine', 'Ambrose'])
  assert.deepEqual(events, ['modern 3', '1John.5.16', 'https://openrouter.ai/api/v1/chat/completions'])
})

test('the planner may decline a lookup, and a direct answer is not discarded for missing citations', async (t) => {
  const events: string[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body))
    events.push(body.tools ? 'planner' : 'answer')
    return Response.json({
      model: body.model,
      usage: { cost: 0 },
      choices: [{ finish_reason: 'stop', message: { content: body.tools ? 'DIRECT' : 'Welcome!' } }],
    })
  })
  const state = await research('Could you give me a word of welcome?', [], {
    ...options,
    workflow: 'ai',
    deep: false,
    web: true,
    search: () => {
      events.push('library')
      return []
    },
  })
  assert.equal(state.result?.answer, 'Welcome!')
  assert.deepEqual(events, ['planner', 'answer'])
})

test('every offline title resolves to the same book online in English and Arabic', () => {
  assert.equal(scriptureBooks.length, 81)
  for (const { aliases, code } of scriptureBooks) {
    for (const title of aliases.slice(0, 2)) {
      assert.equal(parseVerse('Explain ' + title + ' ١:١')?.key, code + '.1.1', title)
    }
  }
  for (const q of [
    '4 John 5:16',
    '٤ يوحنا ٥:١٦',
    'IV John 5:16',
    'IV. John 5:16',
    'Read 2. John 3:17 in Coptic',
    'Read II. John 3:17 in Coptic',
    'Read Ⅲ. John 3:17 in Coptic',
    '٢. يوحنا ٣:١٧',
    '9 Cor 1:1',
    'كتاب ٧ طوبيا ١:١',
    'at 5:16',
  ]) {
    assert.equal(parseVerse(q), undefined, q)
  }
  assert.equal(parseVerse('تفسير رِسَالَة يُوحَنَّا الثَّانية ۱：۳')?.key, '2John.1.3')
  assert.equal(parseVerse('تفسير سفر طوبيت ۴:۳')?.key, 'Tob.4.3')
  assert.equal(parseVerse('3 Macc 2:4')?.key, '3Macc.2.4')
  assert.equal(parseVerse('Read I. John 5:16')?.key, '1John.5.16')
  assert.equal(parseVerse('2. John 1:3')?.key, '2John.1.3')
  assert.equal(parseVerse('Read II.John 1:3')?.key, '2John.1.3')
  assert.equal(parseVerse('1 John 5:16 and John 5:16')?.key, '1John.5.16')
})
