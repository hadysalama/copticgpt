import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { bibleBooks, compareBible, lookupBible, searchBible } from '../web/src/offlineBible.ts'

const originalFetch = globalThis.fetch
const requests: string[] = []
let failNextRequest = false
globalThis.fetch = async (path, options) => {
  assert.equal(options?.mode, 'same-origin')
  assert.equal(options?.redirect, 'error')
  assert.match(String(path), /^\/bible\/(en|ar|cop)\.json\.gz$/)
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
    ['cop', 27, 260, 7956],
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

test('Bohairica preserves the Coptic text, accepts both reference scripts and searches attached words', async () => {
  const [gospel] = await lookupBible('John 1:1', 'cop')
  assert.match(gospel.text, /^ϦⲈⲚ ⲦⲀⲢⲬⲎ ⲚⲈⲠⲒⲤⲀϪⲒ/)
  assert.deepEqual(await searchBible('ⲧⲁⲣⲭⲏ ⲡⲓⲥⲁ̀ϫⲓ', 'cop'), [gospel])
  const [letter] = await lookupBible('١ يو ٥:١٦', 'cop')
  assert.equal(letter.reference, '1 John 5:16')
  assert.match(letter.text, /^ⲈϢⲰⲠ ⲚⲦⲈⲞⲨⲀⲒ/)
  assert.deepEqual(await lookupBible('1 Jn 5:16', 'cop'), [letter])
  assert.deepEqual(await lookupBible('Genesis 1', 'cop'), [])
})

test('parallel readings keep gaps and overlapping chapter ends without dropping or renumbering verses', async () => {
  const languages = ['en', 'ar', 'cop'] as const
  const acts = await compareBible('Acts 8:36–38', languages)
  assert.deepEqual(
    acts.verses.map((v) => v.language + v.verse),
    ['en36', 'ar36', 'cop36', 'ar37', 'cop37', 'en38', 'ar38', 'cop38'],
  )
  assert.match(acts.notice, /missing/)
  const end = await compareBible('Revelation 12:17–18', languages)
  assert.deepEqual(
    end.verses.map((v) => v.language + v.verse),
    ['en17', 'ar17', 'cop17', 'cop18'],
  )
  assert.deepEqual((await compareBible('John 1:1–999', languages)).verses, [])
  const oldTestament = await compareBible('Psalm 23:1', languages)
  assert.match(oldTestament.notice, /New Testament only/)
  assert.deepEqual(
    oldTestament.verses.map((v) => v.language),
    ['en', 'ar'],
  )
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
