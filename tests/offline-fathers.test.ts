import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { offlineFathers, offlineFatherExplanation } from '../web/src/offlineFathers.ts'

const pack = await readFile(new URL('../web/public/bible/fathers.json.gz', import.meta.url))
const original = globalThis.fetch
let requests = 0
globalThis.fetch = async (path, options) => {
  assert.equal(path, '/bible/fathers.json.gz')
  assert.equal(options?.mode, 'same-origin')
  assert.equal(options?.redirect, 'error')
  return ++requests === 1 ? new Response(null, { status: 503 }) : new Response(pack)
}
after(() => {
  globalThis.fetch = original
})

test('offline references retry locally, share the pack and distinguish John from 1 John', async () => {
  await assert.rejects(offlineFathers('1 John 5:16'), /offline patristic references/)
  const [gospel, letter] = await Promise.all([offlineFathers('John 5:16'), offlineFathers('1 John 5:16')])
  assert.equal(requests, 2)
  assert.equal(gospel[0].verse, 'John 5:16')
  assert.equal(letter[0].verse, '1 John 5:16')
  assert.equal(letter.length, 16)
  for (const ref of [
    'First John 5:16',
    '1John.5.16',
    'I Jn. 5:16',
    'I. Jn. 5:16',
    '١. يو ٥:١٦',
    '١ يو ٥:١٦',
    'يوحنا الأولى ٥:١٦',
  ]) {
    assert.deepEqual(await offlineFathers(ref), letter, ref)
  }
  assert.deepEqual(await offlineFathers('1 John 5:16–17'), [
    ...letter,
    ...(await offlineFathers('1 John 5:17')),
  ])
  assert.equal((await offlineFathers('Susanna 1:19'))[0].verse, 'Susanna 1:19')
  assert.ok((await offlineFathers('Psalm 23')).some((r) => r.verse === 'Psalms 23:1'))
  for (const ref of ['1 John 10:9', '1 John 5:17-16', 'John 3:0', '4 John 1:1', 'John 5:1-999', '']) {
    assert.deepEqual(await offlineFathers(ref), [], ref)
  }
  assert.equal(requests, 2)
})

test('only individually reviewed passages receive explanations', async () => {
  const rows = await offlineFathers('1 John 5:16')
  const expected = [
    ['Augustine of Hippo', '30', 'npnf106.v.ii.xxii'],
    ['Ambrose of Milan', '337', 'npnf210.iv.vi.ii.x'],
    ['John Cassian', '419', 'npnf211.iv.v.ii.ix'],
    ['Clement of Alexandria', '362', 'anf02.vi.iv.ii.xv'],
    ['Tertullian', '76', 'anf04.iii.viii.ii'],
  ]
  for (const [i, [author, page, section]] of expected.entries()) {
    const row = rows[i]
    assert.ok(row.source.startsWith(author + ' · '))
    assert.ok(row.source.endsWith(' · p. ' + page))
    assert.equal(row.url, 'https://ccel.org/ccel/schaff/' + section.split('.')[0] + '/' + section + '.html')
    assert.ok(offlineFatherExplanation(row))
    assert.match(offlineFatherExplanation(row, 'ar')!, /[\u0621-\u064a]/)
    assert.equal(offlineFatherExplanation({ ...row, verse: '1 John 5:17' }), undefined)
  }
  assert.ok(rows.some((r) => r.source.includes('Hippolytus of Rome (attributed)')))
  assert.equal(rows.filter((r) => offlineFatherExplanation(r)).length, 5)
  assert.equal(offlineFatherExplanation({ verse: '1 John 5:16', url: 'https://example.com/' }), undefined)
})

test('the compact index contains public metadata only and safe CCEL section names', () => {
  assert.ok(pack.length < 2_000_000)
  const json = gunzipSync(pack).toString('utf8')
  assert.doesNotMatch(json, /[a-f0-9]{24}|pinecone|\.local|https?:|[\\/]|\.(?:xml|pdf|txt|docx)\b|lectures/i)
  const { books, works, sections, refs } = JSON.parse(json)
  assert.ok(Object.keys(refs).length > 18000)
  assert.ok(works.some((name: string) => name.startsWith('Anonymous · ')))
  for (const [work, section] of sections) {
    assert.ok(works[work]?.length <= 180)
    assert.match(section, /^(?:anf0[1-9]|npnf[12](?:0[1-9]|1[0-4]))(?:\.[a-zA-Z0-9_]+)+$/)
  }
  for (const [key, pairs] of Object.entries(refs as Record<string, number[]>)) {
    const [book, chapter, verse] = key.split('.')
    assert.ok(+verse > 0 && +verse <= books[book][1][+chapter - 1])
    assert.ok(pairs.length > 0 && pairs.length <= 32 && pairs.length % 2 === 0)
    for (let i = 0; i < pairs.length; i += 2) {
      assert.ok(sections[pairs[i]])
      assert.ok(Number.isInteger(pairs[i + 1]) && pairs[i + 1] > 0 && pairs[i + 1] < 1000)
    }
  }
})
