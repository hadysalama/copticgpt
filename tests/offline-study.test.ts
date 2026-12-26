import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { findReference, studyRequest } from '../web/src/offlineStudy.ts'
import { findGuides, guides, localAnswer } from '../web/src/library.ts'

const originalFetch = globalThis.fetch
let assets = 0
globalThis.fetch = async (url, options) => {
  assets++
  assert.match(String(url), /^\/bible\/(en|ar|cop|fathers)\.json\.gz$/)
  assert.equal(options?.mode, 'same-origin')
  return new Response(await readFile(new URL('../web/public' + url, import.meta.url)))
}
after(() => {
  globalThis.fetch = originalFetch
})
test('pastoral questions stay out of Bible and book searches even without an AI model', async () => {
  const before = assets
  for (const hasModel of [true, false]) {
    const result = await studyRequest(
      'I want to switch Father of Confessions. Mine is very mean and rude to me. What should I do?',
      hasModel,
    )
    assert.equal(result.turn?.kind, 'Offline')
    assert.match(result.turn!.answer, /another priest/)
    assert.equal(result.turn!.links!.length, 1)
  }
  assert.equal(assets, before)
})
test('embedded Scripture references preserve the numbered epistle even after a pronoun', async () => {
  for (const question of [
    '1 John 5:16',
    'Can I see 1 John 5:16?',
    'Please show me I John 5:16',
    'read 1 John 5:16',
    'Read I. John 5:16',
    'Read 1.John 5:16',
    'Read Ⅰ. John 5.16',
  ]) {
    const { turn } = await studyRequest(question, false)
    assert.match(turn!.answer, /^1 John 5:16\n/)
  }
  for (const term of [
    '4 John 5:16',
    'explain 1 John 21:1',
    'Second John 4:3',
    '1 John 5:38',
    'Read 2. John 3:17',
    'Read II. John 3:17',
    'Read Ⅲ. John 3:17',
    'Read ٢. يوحنا ٣:١٧',
  ]) {
    for (const language of ['en', 'cop', 'ar'] as const)
      assert.equal(await findReference(term, language), undefined, term)
  }
  const { turn } = await studyRequest('Read John 5 in Arabic', false)
  assert.match(turn!.answer, /يوحنا 5:1/)
})
test('patristic lookup gives reviewed notes and links, including for the shorter Fathers prompt', async () => {
  for (const question of [
    'Can you pull ECF commentary on 1 John 5:16?',
    'Fathers on 1 John 5:16',
    'تفسير الآباء ١ يوحنا ٥:١٦',
  ]) {
    const { turn } = await studyRequest(question, true)
    assert.equal(turn?.model, 'Church Fathers')
    assert.equal(turn.sources.length, 17)
    assert.equal(turn.links?.length, turn.sources.length)
    assert.equal((turn.answer.match(/\[\d+\]/g) ?? []).length, 5)
    assert(turn.sources.some((s) => s.includes('Ambrose')))
  }
  const { turn } = await studyRequest('Fathers on John 1', false)
  assert.match(turn!.answer, /first 25/)
  assert.equal(turn!.sources.length, 26)
})
test('passage tools work with either model state, with both editions, and for keyword searches', async () => {
  for (const hasModel of [true, false]) {
    const result = await studyRequest('Compare John 3:16 in English and Arabic', hasModel)
    assert.equal(result.turn?.sources.length, 2)
    assert.match(result.turn!.answer, /John 3:16/)
    assert.match(result.turn!.answer, /يوحنا 3:16/)
    const search = await studyRequest('Search the Bible for love one another', hasModel)
    assert.equal(search.turn?.model, 'Bible search')
    assert.match(search.turn!.answer, /love/i)
  }
  const explanation = await studyRequest('Explain John 3:16', true)
  assert.match(explanation.reading!.text, /John 3:16/)
  const noModel = await studyRequest('Explain John 3:16', false)
  assert.match(noModel.turn!.answer, /Install a local model/)
  assert.equal((await studyRequest('What’s the Coptic date today?', true)).turn?.model, 'Coptic calendar')
  assert.equal((await studyRequest('How do I pray the Sixth Hour?', false)).turn?.model, 'Agpeya')
})
test('Coptic Scripture requests work without generation and never turn a missing text into another edition', async () => {
  for (const hasModel of [true, false]) {
    for (const query of ['Read 1 John 5:16 in Coptic', 'اقرأ ١ يوحنا ٥:١٦ بالقبطية']) {
      const { turn } = await studyRequest(query, hasModel)
      assert.match(turn!.answer, /^1 John 5:16 · Coptic\nⲈϢⲰⲠ/)
      assert.match(turn!.sources[0], /Bohairica/)
    }
    const all = await studyRequest('Compare John 1 in English, Arabic and Coptic', hasModel)
    assert.equal(all.turn?.sources.length, 3)
    assert.match(all.turn!.answer, /John 1:51 · Coptic/)
    const pair = await studyRequest('Compare Acts 8:37 in English and Coptic', hasModel)
    assert.match(pair.turn!.answer, /Acts 8:37 · Coptic/)
    assert.match(pair.turn!.answer, /missing/)
    const search = await studyRequest('Search the Bible for ⲧⲁⲣⲭⲏ ⲡⲓⲥⲁϫⲓ', hasModel)
    assert.match(search.turn!.answer, /John 1:1 · Coptic/)
    const absent = await studyRequest('Read Genesis 1:1 in Bohairic Coptic', hasModel)
    assert.match(absent.turn!.answer, /New Testament only/)
    assert.doesNotMatch(absent.turn!.answer, /In the beginning/)
    const tradition = await studyRequest('Coptic Orthodox commentary on 1 John 5:16', hasModel)
    assert.match(tradition.turn!.sources.at(-1)!, /World English/)
  }
})

test('explicit translation requests and Arabic pairs preserve the editions the reader named', async () => {
  for (const question of ['Coptic translation of Genesis 1:1', 'Show the Coptic version of Psalm 23:1']) {
    const { turn } = await studyRequest(question, true)
    assert.match(turn!.answer, /New Testament only/)
    assert.equal(turn!.sources.length, 0)
  }
  for (const question of ['John 1:1 (Coptic)', 'Search the Bible for ⲧⲁⲣⲭⲏ ⲡⲓⲥⲁϫⲓ in Coptic']) {
    const { turn } = await studyRequest(question, false)
    assert.match(turn!.answer, /John 1:1 · Coptic\nϦⲈⲚ/)
    assert.equal(turn!.sources.length, 1)
  }
  for (const question of ['اقرأ يوحنا ١:١ بالعربية والقبطية', 'اقرأ يوحنا ١ بالقبطية والعربية']) {
    const { turn } = await studyRequest(question, true)
    assert.equal(turn!.sources.length, 2)
    assert.match(turn!.answer, /يوحنا 1:1/)
    assert.match(turn!.answer, /John 1:1 · Coptic/)
  }
  const { turn } = await studyRequest('Read Acts 19:40-41 in Coptic', true)
  assert.match(turn!.answer, /Acts 19:40 · Coptic/)
  assert.doesNotMatch(turn!.answer, /Acts 19:41/)
  assert.match(turn!.answer, /missing/)
  assert.equal(turn!.sources.length, 1)
  for (const input of ['Read II. John 3:17 in Coptic', 'Read 2. John 3:17', 'اقرأ ٣. يوحنا ٣:١٧']) {
    const result = await studyRequest(input, true)
    assert.equal(result.turn?.model, 'Bible', input)
    assert.equal(result.turn?.sources.length, 0, input)
    assert.equal(result.reading, undefined)
    assert.match(result.turn!.answer, /Check the book|راجع اسم السفر/)
  }
})

test('all expanded guides resolve to their own answers and handle natural topic questions', () => {
  for (const g of guides) assert.equal(localAnswer(g.question).answer, g.answer)
  for (const [q, id] of [
    ['When is Chrismation?', 'wico-chrismation'],
    ['What is the Orthodox Trinity?', 'wico-trinity'],
    ['How do I switch my Father of Confession?', 'wico-father-of-confession'],
    ['What is Coptic Orthodoxy?', 'wico-introduction'],
  ])
    assert.equal(findGuides(q)[0]?.id, id)
  assert.deepEqual(findGuides('Which of Matthew, Mark and Luke comes first in Bible order?'), [])
})

test('a broad offline request includes three reviewed modern pages without misattributing the parish edition', async () => {
  for (const question of [
    'Can you pull all commentary on 1 John 5:16?',
    'جميع التفاسير على رسالة يوحنا الأولى ٥:١٦',
  ]) {
    const { turn } = await studyRequest(question, false)
    assert.equal(turn?.model, 'Commentaries')
    assert.equal(turn.sources.length, 20)
    assert.equal(turn.sources.length, turn.links?.length)
    assert.equal((turn.answer.match(/\[\d+\]/g) ?? []).length, 8)
    assert.match(turn.sources[16], /Tadros .*p\. 54$/)
    assert.match(turn.sources[17], /Fekry .*p\. 54$/)
    assert.match(turn.sources[18], /Lamei .*p\. 30$/)
    assert.match(turn.answer, /collection|مجموعة/)
  }
  const modern = (await studyRequest('Tadross on 1 Jn 5:16', true)).turn!
  assert.equal(modern.sources.length, 2)
  assert.match(modern.sources[0], /Tadros/)
  assert.doesNotMatch(modern.answer, /Augustine/)
  const unrelated = (await studyRequest('All commentary on John 5:16', false)).turn!
  assert(!unrelated.sources.some((s) => s.includes('Tadros')))
})
