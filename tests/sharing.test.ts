import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plainAnswer, shareFragment, readShared } from '../web/src/sharing.ts'
import { localAnswer, type Turn } from '../web/src/library.ts'
import { requestedService } from '../epignosis/services.ts'
test('share links carry one multilingual answer and safe citations without private request fields', async () => {
  const turn: Turn = {
    question: 'ماذا تعني المحبة؟',
    answer: 'Love [1]',
    kind: 'AI',
    sources: ['A', 'B'],
    links: ['https://ccel.org/example', 'javascript:alert(1)'],
    requestId: 'private',
    consent: 'private',
    model: 'private',
    tools: ['private'],
  }
  const text = plainAnswer(turn)
  assert.match(text, /\[1\] A\nhttps:\/\/ccel.org\/example/)
  assert(!text.includes('private') && !text.includes('javascript:'))
  const link = await shareFragment(turn)
  const decoded = await readShared(link)
  const native = globalThis.DecompressionStream
  Reflect.deleteProperty(globalThis, 'DecompressionStream')
  try {
    assert.deepEqual(await readShared(link), decoded)
  } finally {
    globalThis.DecompressionStream = native
  }
  assert.deepEqual(decoded, {
    question: turn.question,
    answer: turn.answer,
    kind: 'AI',
    sources: turn.sources,
    links: ['https://ccel.org/example', null],
  })
  await assert.rejects(readShared(link.slice(0, 25)))
  await assert.rejects(readShared('#share/1z' + 'x'.repeat(100000)))
  assert.equal(localAnswer('1 John 1:1').kind, 'Help')
})
test('typed service calls restrict external inputs to a date, a Greek word or an explicit verse', () => {
  const today = new Date('2026-12-25T00:00:00Z')
  assert.deepEqual(requestedService('What are the readings today?', today), {
    name: 'readings',
    date: '2026-12-25',
  })
  assert.deepEqual(requestedService('What does G3056 mean?'), { name: 'lookup_lexicon', word: 'G3056' })
  assert.deepEqual(requestedService('What is John 1:1 in Greek?'), {
    name: 'get_verse',
    ref: 'John 1:1',
    old: false,
  })
  assert.equal(requestedService('What are the readings on 2027-02-31?'), undefined)
})
