import { test } from 'node:test'
import assert from 'node:assert/strict'
import { comparisonPassages, comparisonQueries, matchesCommentary } from '../epignosis/compare.ts'

const malaty = 'Fr. Tadros Y. Malaty'
const fekry = 'Fr. Antonios Fekry'
const lamei = 'Fr. Dawood Lamei'
function hit(author: string, book: string, page: number) {
  const source = author + ' · ' + book + ' · p. ' + page
  return { source, text: 'Text of ' + source }
}

test('comparison requests create a distinct, scoped query for each commentator', () => {
  const all = comparisonQueries('Compare the commentaries on 1 John 5:16')
  assert.deepEqual(
    all.map((q) => q.collection),
    [malaty, fekry, lamei],
  )
  assert.equal(new Set(all.map((q) => q.query)).size, 3)
  for (const q of all) {
    assert(q.query.startsWith('1 John 5:16'))
    assert(q.query.includes(q.collection))
  }
  assert(all[1].query.includes('1 يوحنا'))
  const named = comparisonQueries('Lamei versus Tadros Malaty on 1 Cor 12:1')
  assert.deepEqual(
    named.map((q) => q.collection),
    [lamei, malaty],
  )
  assert(named.every((q) => q.query.startsWith('1 Corinthians 12:1')))
  assert.deepEqual(
    comparisonQueries('What does Fekry say about the resurrection?').map((q) => q.collection),
    [fekry],
  )
})

test('Arabic aliases, diacritics, digit forms and numbered letters are preserved', () => {
  const q = comparisonQueries('قارن بين تادرس يعقوب ملطى وأنطونيوس فِكري وداود لمعي في ١ يوحنا ٥:١٦')
  assert.deepEqual(
    q.map((request) => request.collection),
    [malaty, fekry, lamei],
  )
  assert(q.every((request) => request.query.startsWith('1 John 5:16')))
  assert.equal(comparisonQueries('تفسير أبونا داود لمعي في يوحنا ۳:۱۶')[0]?.collection, lamei)
})

test('unrelated comparisons and patristic requests stay on their own paths', () => {
  for (const q of [
    'Compare the liturgies',
    'Compare ECF commentaries on John 1:1',
    'What does John 1:1 say?',
    'Church Fathers only on Romans 8:28',
    'تفسير الآباء على يوحنا ٣:١٦',
  ]) {
    assert.deepEqual(comparisonQueries(q), [])
  }
})

test('only the requested book and collection survive, allowing combined titles and volumes', () => {
  const [m, f] = comparisonQueries('Tadros vs Fekry on 1 John 5:16')
  assert(matchesCommentary(m, malaty + ' · 1 John 2 John 3 John'))
  assert(matchesCommentary(f, fekry + ' · 1 John (Arabic) · St. Mina'))
  for (const title of ['John v1', 'John (Arabic)', '2 John', '3 John'])
    assert(!matchesCommentary(m, malaty + ' · ' + title))
  assert(!matchesCommentary(f, fekry + ' · Gospels, Part 3 (Arabic) · St. Mina'))
  assert(!matchesCommentary(m, lamei + ' · 1 John (Arabic) · St. Mina'))
  const [gm, gf] = comparisonQueries('Malaty and Fekry on John 5:16')
  assert(matchesCommentary(gm, malaty + ' · John v2'))
  assert(matchesCommentary(gf, fekry + ' · Gospels, Part 2 (Arabic) · St. Mina'))
  assert(!matchesCommentary(gm, malaty + ' · 1 John 2 John 3 John'))
})

test('interleaving caps at five sources and ignores duplicate, blank or mismatched passages', () => {
  const queries = comparisonQueries('Compare interpretations on Genesis 1:1')
  const pages = (name: string) => [1, 2, 3, 4, 5].map((p) => hit(name, 'Genesis (Arabic)', p))
  const a = pages(malaty),
    b = pages(fekry),
    c = pages(lamei)
  const result = comparisonPassages(queries, [
    [hit(malaty, 'Exodus', 1), ...a],
    [a[0], { ...b[0], text: ' ' }, ...b],
    [c[0], c[0]],
  ])
  assert.deepEqual(result, [a[0], b[0], c[0], a[1], b[1]])
  assert.deepEqual(comparisonPassages(queries, [[], [b[0], b[0]]]), [b[0]])
})

test('explicit verse markers outrank nearby or longer numbers without losing the Arabic passage', () => {
  const queries = comparisonQueries('What does Fekry say on 1 John 5:16?')
  const a = { ...hit(fekry, '1 John (Arabic)', 1), text: '15:16, 5:160' }
  const b = { ...hit(fekry, '1 John (Arabic)', 2), text: '١ يوحنا ٥ : ١٦' }
  assert.deepEqual(comparisonPassages(queries, [[a, b]]), [b, a])
})

test('multilingual commentary lookups keep the right book, author and edition', () => {
  const [m] = comparisonQueries('كيف شرح تادرس سفر طوبيت ٤:٣؟')
  assert.equal(m.verse, 'Tob.4.3')
  assert.match(m.query, /^Tobit 4:3 طوبيا/)
  assert(matchesCommentary(m, malaty + ' · Tobit (Arabic)'))
  assert(!matchesCommentary(m, malaty + ' · Job (Arabic)'))
  const [f] = comparisonQueries('تفسير أنطونيوس فكري لسفر المكابيين الثاني ۲:۳')
  assert.match(f.query, /^2 Maccabees 2:3 2 مكابيين/)
  assert(matchesCommentary(f, fekry + ' · 2 Maccabees (Arabic) · St. Mina'))
  assert(!matchesCommentary(f, fekry + ' · 1 Maccabees (Arabic) · St. Mina'))
  assert.equal(comparisonQueries('Tadross on Wisdom of Solomon 1:2')[0].verse, 'Wis.1.2')
  assert.equal(comparisonQueries('Tadrous on 1 John 5:16')[0].collection, malaty)
})
