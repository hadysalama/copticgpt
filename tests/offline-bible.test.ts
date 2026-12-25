import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { bibleBooks, lookupBible, searchBible } from '../web/src/offlineBible.ts'

const originalFetch = globalThis.fetch
const requests: string[] = []
let failNextRequest = false
globalThis.fetch = async (path, options) => {
  assert.equal(options?.mode, 'same-origin')
  assert.equal(options?.redirect, 'error')
  assert.match(String(path), /^\/bible\/(en|ar)\.json\.gz$/)
  requests.push(String(path))
  if (failNextRequest) {
    failNextRequest = false
    return new Response(null, { status: 503 })
  }
  return new Response(await readFile(new URL('../web/public' + path, import.meta.url)))
}
after(() => {
  globalThis.fetch = originalFetch
})

test('failed loads can retry and simultaneous readers share the same local pack', async () => {
  failNextRequest = true
  await assert.rejects(lookupBible('John 3:16'), /offline Bible pack/)
  const [[gospel], [letter]] = await Promise.all([lookupBible('John 5:16'), lookupBible('1 John 5:16')])
  assert.deepEqual(requests, ['/bible/en.json.gz', '/bible/en.json.gz'])
  assert.equal(gospel.reference, 'John 5:16')
  assert.equal(letter.reference, '1 John 5:16')
  assert.notEqual(gospel.text, letter.text)
  for (const ref of ['1Jn5:16', '1 Jn. 5:16', 'I John 5:16', 'First John 5:16', '١ يو ٥:١٦']) {
    assert.deepEqual(await lookupBible(ref), [letter], ref)
  }
})

test('chapter, range, verse gaps and Deuterocanon retain the publisher’s numbering', async () => {
  assert.equal((await lookupBible('Ps. 23')).length, 6)
  assert.deepEqual(
    (await lookupBible('Jn 3:16–18')).map((v) => v.verse),
    [16, 17, 18],
  )
  assert.deepEqual(
    (await lookupBible('Sirach 1:4-8')).map((v) => v.verse),
    [4, 6, 8],
  )
  assert.equal((await lookupBible('Psalm 151:2'))[0].reference, 'Psalm 151:2')
  assert.equal((await lookupBible('Greek Daniel 13:1'))[0].book, 'Daniel (Greek)')
  assert.equal((await lookupBible('Wisdom of Solomon 1:1'))[0].book, 'Wisdom')
  assert.deepEqual(await lookupBible('Wisdom 1:1', 'ar'), [])
  assert.equal((await lookupBible('طوبيت ٤:٣'))[0].reference, 'Tobit 4:3')
  assert.equal((await lookupBible('المكابيين الثالث ۱:۱'))[0].reference, '3 Maccabees 1:1')
  for (const ref of [
    'John 5:17-12',
    'Jn 3:16-999',
    'Jn 3:0',
    'Jn 99',
    '4 John 3:16',
    'John 3:16 extra',
    'Sir 1:5',
  ]) {
    assert.deepEqual(await lookupBible(ref), [], ref)
  }
})

test('all packaged chapters are addressable in their own edition', async () => {
  for (const [language, entries, chapters, verses] of [
    ['en', 81, 1402, 38029],
    ['ar', 66, 1189, 31104],
  ] as const) {
    const books = await bibleBooks(language)
    assert.equal(books.length, entries)
    assert.equal(
      books.reduce((n, book) => n + book.chapters, 0),
      chapters,
    )
    let count = 0
    for (const book of books) {
      for (let chapter = 1; chapter <= book.chapters; chapter++) {
        const results = await lookupBible(book.name + ' ' + chapter, language)
        assert.equal(results[0]?.book, book.name)
        assert.equal(results[0]?.chapter, chapter)
        count += results.length
      }
    }
    assert.equal(count, verses)
  }
})

test('Arabic lookup accepts local and English aliases and both Arabic digit forms', async () => {
  const verses = await lookupBible('١ يُوحَنَّا ٥:١٦–١٧', 'ar')
  assert.equal(verses[0].book, '1 يوحنا')
  assert.deepEqual(verses, await lookupBible('1 John 5:16-17', 'ar'))
  assert.deepEqual(verses, await lookupBible('رسالة يوحنا الأولى ۵:۱۶-۱۷', 'ar'))
  assert.equal((await lookupBible('يو ٥:١٦', 'ar'))[0].book, 'يوحنا')
})

test('keyword search ignores punctuation, case and Arabic vocalization, with no further fetches', async () => {
  await Promise.all([bibleBooks('en'), bibleBooks('ar')])
  const before = requests.length
  assert.equal((await searchBible('world, GOD loved'))[0].reference, 'John 3:16')
  const arabic = await searchBible('أحب الله العالم', 'ar')
  assert.equal(arabic[0].reference, 'يوحنا 3:16')
  assert.match(arabic[0].text, /\p{M}/u)
  assert.deepEqual(await searchBible('أَحَبَّ ٱللهُ ٱلْعَالَمَ', 'ar'), arabic)
  assert.equal((await searchBible('God', 'en', 3)).length, 3)
  assert.deepEqual(await searchBible('  !!!  '), [])
  assert.deepEqual(await searchBible('God', 'en', 0), [])
  assert.equal(requests.length, before)
})
