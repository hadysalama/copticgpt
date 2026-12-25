import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chapterPages, editionTitles } from '../web/src/commentaryPages.ts'

const [tobit, sirach, maccabees, reflection] = editionTitles

test('the four local titles preserve the joint credits and distinguish editions', () => {
  const joint = 'Fr. Tadros Y. Malaty and Deacon Bishoy Boshra Fayez · '
  assert.deepEqual(editionTitles, [
    joint + 'Tobit (Arabic, 2017 preliminary edition)',
    joint + 'Sirach (Arabic, expanded 2017 edition)',
    'Fr. Tadros Y. Malaty · Third Maccabees (Arabic, 2009) · Introduction and Scripture',
    'Fr. Tadros Y. Malaty · May I Know You, Love You, and Acquire You! · Reflection on Sirach 24 (English)',
  ])
})

test('all 65 chapters have unique opening pages and edition links independent of verse numbers', () => {
  for (const [name, title, chapters, first, last] of [
    ['Tobit', tobit, 14, 28, 183],
    ['Sirach', sirach, 51, 52, 832],
  ] as const) {
    let previous = 0
    for (let i = 1; i <= chapters; i++) {
      const question = name + ' ' + i
      const pages = chapterPages(question)
      const [opening] = pages
      assert.equal(opening.edition, 'chapter')
      assert.ok(opening.url && opening.url.startsWith('https://'))
      assert.doesNotMatch(opening.url, /st-takla/)
      const page = Number(opening.source.split(' · p. ').at(-1))
      assert.equal(opening.source, title + ' · p. ' + page)
      assert.ok(Number.isInteger(page) && page > previous)
      if (i === 1) assert.equal(page, first)
      if (i === chapters) assert.equal(page, last)
      previous = page
      assert.deepEqual(chapterPages('Explain ' + question + ':1–3'), pages)
      assert.equal(pages.filter((p) => p.edition === 'chapter').length, 1)
    }
  }
})

test('Arabic and English references share the same opening pages and separate reflection', () => {
  const pages = chapterPages('تفسير يشوع بن سيراخ ٢٤:١ وطوبيا ٤:٣')
  assert.deepEqual(pages, chapterPages('Malaty on Sirach 24:1 and Tobit 4:3'))
  assert.deepEqual(pages.map(({ source, edition }) => [source, edition]), [
    [sirach + ' · p. 501', 'chapter'],
    [tobit + ' · p. 73', 'chapter'],
    [reflection + ' · p. 1', 'reflection'],
  ])
  assert.match(pages[2].url!, /^https:\/\/ml\.coptic-treasures\.com\//)
  assert.deepEqual(chapterPages('Meditation on Ecclesiasticus 24'), chapterPages('سي ۲۴'))
  assert.equal(chapterPages('Sirach 23').length, 1)
  assert.equal(chapterPages('Sirach 25').length, 1)
})

test('whole books and Third Maccabees only supply introductions', () => {
  for (const [question, title, page] of [
    ['Commentary on Tobit', tobit, 10],
    ['مقدمة سفر يشوع بن سيراخ', sirach, 8],
    ['3 Mac 1:1', maccabees, 3],
    ['Commentary on 3 Maccabees 7', maccabees, 3],
    ['تفسير سفر المكابيين الثالث', maccabees, 3],
  ] as const) {
    const result = chapterPages(question)
    assert.equal(result.length, 1)
    assert.equal(result[0].source, title + ' · p. ' + page)
    assert.equal(result[0].edition, 'introduction')
  }
})

test('duplicate references and bounded ranges retain at most twenty distinct pages', () => {
  assert.deepEqual(chapterPages('Explain Tobit 4:2 and Tobit 4:5'), chapterPages('Tobit 4'))
  assert.deepEqual(chapterPages('Sirach 24–25'), chapterPages('Explain Sirach 24 and Sirach 25'))
  const pages = chapterPages('Explain Sirach chapters 20–51')
  assert.equal(pages.length, 20)
  assert.equal(new Set(pages.map((p) => p.source)).size, 20)
  assert.ok(pages.every((p) => p.edition === 'chapter'))
  assert.equal(pages[0].source, sirach + ' · p. 433')
  assert.equal(pages.at(-1)?.source, sirach + ' · p. 702')
})

test('a list of complete references or chapters excludes verse numbers and unrelated prose', () => {
  const list = chapterPages('Commentary on Tobit 3, Tobit 4, and Tobit 7')
  assert.deepEqual(chapterPages('Tobit chapters 3–4 and 7'), list)
  assert.deepEqual(chapterPages('طوبيت ٣، ٤ و٧'), list)
  assert.deepEqual(chapterPages('Tobit 4:1; Sirach 24:2'), chapterPages('Explain Tobit 4 and Sirach 24'))
  assert.deepEqual(chapterPages('طوبيا ٤:١ ويشوع بن سيراخ ٢٤:٢'), chapterPages('Tobit 4; Sirach 24'))
  assert.deepEqual(chapterPages('Explain Sirach 12:1,2,3'), chapterPages('Sirach 12'))
  assert.deepEqual(chapterPages('Tobit 4 and anything else'), [])
})

test('unrelated, patristic, quotation and invalid references never return an opening', () => {
  for (const q of [
    'Sirach 0', 'Tobit 1-15', 'Explain Sirach 52', 'Explain Sirach 3–2', '3 Mac 8',
    'Quote Malaty on Sirach 24', 'Quote Tobit 4', 'تلاوة طوبيت ٤',
    'ECF commentary on Tobit 4', 'تفسير الآباء لسفر يشوع بن سيراخ ٢٤',
    'Fr. Antonios Fekry on Tobit 4', 'Who is Tobias?', 'Explain Ecclesiastes 1',
    'Explain 1 Maccabees 3:1', 'تفسير المكابيين الثاني ٣',
  ]) assert.deepEqual(chapterPages(q), [], q)
})
