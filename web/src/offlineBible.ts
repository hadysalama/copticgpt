import { bundledRuntime } from './modelAssets.ts'
import { normalizeBookNumbers } from './bookNumbers.ts'

export const bibleEditions = {
  en: 'World English Bible (WEB)',
  ar: 'Arabic Van Dyck',
  cop: 'Bohairic Coptic · Bohairica 1.2 · New Testament only',
} as const
export type BibleLanguage = keyof typeof bibleEditions
export type BibleVerse = {
  reference: string
  text: string
  book: string
  chapter: number
  verse: number
  language: BibleLanguage
}

type Book = {
  code: string
  name: string
  aliases: string[]
  chapters: (string | null)[][]
}
type Edition = { books: Book[]; aliases: Map<string, Book> }

const files = bundledRuntime
  ? { en: '/bible/en.json', ar: '/bible/ar.json', cop: '/bible/cop.json' }
  : { en: '/bible/en.json.gz', ar: '/bible/ar.json.gz', cop: '/bible/cop.json.gz' }
const editions = new Map<BibleLanguage, Promise<Edition>>()

function fold(value: string) {
  return value
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}ـ]+/gu, '')
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
}

function bookKey(value: string) {
  return fold(value)
    .trim()
    .replace(/^(?:first|i|1st)\b/, '1')
    .replace(/^(?:second|ii|2nd)\b/, '2')
    .replace(/^(?:third|iii|3rd)\b/, '3')
    .replace(/^(?:fourth|iv|4th)\b/, '4')
    .replace(/[.\s()]/g, '')
}

async function load(language: BibleLanguage): Promise<Edition> {
  // Fixed app assets, pre-cached by the service worker. Neither queries nor
  // references are included in a URL or sent to a provider.
  const response = await fetch(files[language], { mode: 'same-origin', redirect: 'error' })
  if (!response.ok) throw Error('Could not open the offline Bible pack.')
  const bytes = new Uint8Array(await response.arrayBuffer())
  let json
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    // Some hosts set Content-Encoding: gzip, so fetch already decoded it.
    json = new TextDecoder().decode(bytes)
  } else if (typeof DecompressionStream === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    json = await new Response(stream).text()
  } else {
    const { gunzipSync } = await import('fflate')
    json = new TextDecoder().decode(gunzipSync(bytes))
  }
  const data: { language: string; books: Book[] } = JSON.parse(json)
  if (data.language !== language || !data.books?.length) throw Error('Invalid offline Bible pack.')
  const aliases = new Map<string, Book>()
  for (const book of data.books) {
    for (const name of [book.code, ...book.aliases]) aliases.set(bookKey(name), book)
  }
  return { books: data.books, aliases }
}

function edition(language: BibleLanguage) {
  let pending = editions.get(language)
  if (!pending) {
    pending = load(language).catch((error) => {
      editions.delete(language)
      throw error
    })
    editions.set(language, pending)
  }
  return pending
}

export async function bibleBooks(language: BibleLanguage = 'en') {
  const { books } = await edition(language)
  return books.map(({ name, chapters }) => ({ name, chapters: chapters.length }))
}

function row(book: Book, chapter: number, verse: number, text: string, language: BibleLanguage): BibleVerse {
  const label = book.code === 'PSX' ? book.name : `${book.name} ${chapter}`
  return { reference: `${label}:${verse}`, text, book: book.name, chapter, verse, language }
}

/** One chapter, one verse or an inclusive range in a single chapter. */
export async function lookupBible(reference: string, language: BibleLanguage = 'en'): Promise<BibleVerse[]> {
  return readVerses(reference, language, false)
}

function address(reference: string) {
  if (reference.length > 180) return null
  return /^(.+?)\s*(\d{1,3})(?:\s*[:.：]\s*(\d{1,3})(?:\s*[-–—−]\s*(\d{1,3}))?)?$/u.exec(
    fold(normalizeBookNumbers(reference)).trim(),
  )
}

async function readVerses(
  reference: string,
  language: BibleLanguage,
  allowOverlap: boolean,
): Promise<BibleVerse[]> {
  const match = address(reference)
  if (!match) return []
  const { aliases } = await edition(language)
  let book = aliases.get(bookKey(match[1]))
  let chapter = Number(match[2])
  // The WEB publishes Psalm 151 separately as a one-chapter book.
  if (book?.code === 'PSA' && chapter === 151) {
    book = aliases.get('psx')
    chapter = 1
  }
  const verses = book?.chapters[chapter - 1]
  if (!book || !verses) return []
  const first = Number(match[3] ?? 1)
  const last = Number(match[4] ?? match[3] ?? verses.length)
  if (first < 1 || last < first || (!allowOverlap && last > verses.length)) return []
  const matches: BibleVerse[] = []
  for (let n = first; n <= Math.min(last, verses.length); n++) {
    const text = verses[n - 1]
    if (text) matches.push(row(book, chapter, n, text, language))
  }
  return matches
}

export function verseLabel(verse: BibleVerse) {
  return verse.language === 'cop' ? verse.reference + ' · Coptic' : verse.reference
}

/** Return only the requested editions and keep gaps in the publisher's numbering. */
export async function compareBible(
  reference: string,
  languages: readonly BibleLanguage[],
  locale: 'en' | 'ar' = 'en',
) {
  const match = address(reference)
  const empty = { verses: [] as BibleVerse[], notice: '' }
  if (!match || !languages.length) return empty
  const unique = [...new Set(languages)]
  const rows = await Promise.all(unique.map((code) => lookupBible(reference, code)))
  if (rows.every((group) => !group.length)) {
    // Check the range in other editions before allowing an overlap. Never
    // put their text in the result or silently truncate an invalid request.
    let valid = false
    for (const other of ['en', 'ar', 'cop'] as const) {
      if (!unique.includes(other) && (await lookupBible(reference, other)).length) {
        valid = true
        break
      }
    }
    if (!valid) return empty
  }
  for (const [i, group] of rows.entries()) {
    if (!group.length) rows[i] = await readVerses(reference, unique[i], true)
  }
  const verses = rows.flat().sort((left, right) => left.verse - right.verse)
  const count = match[4] ? Number(match[4]) - Number(match[3]) + 1 : new Set(verses.map((v) => v.verse)).size
  let notice = ''
  if (unique.includes('cop') && !rows[unique.indexOf('cop')].length) {
    const inBook = (await edition('cop')).aliases.has(bookKey(match[1]))
    if (inBook) {
      notice =
        locale === 'ar'
          ? 'لا يوجد نص لهذا المرجع في الطبعة القبطية. راجع ترقيم الآيات في طبعة أخرى.'
          : 'Bohairica has no text at this verse number. Check the numbering in another edition.'
    } else {
      notice =
        locale === 'ar'
          ? 'تشمل الطبعة القبطية العهد الجديد فقط.'
          : 'Bohairica contains the New Testament only. Try another edition for this book.'
    }
  } else if (rows.some((group) => group.length !== count)) {
    notice =
      locale === 'ar'
        ? 'بعض الآيات غير متاحة. احتفظنا بترقيم الآيات في كل طبعة.'
        : 'Some verses are missing. Each edition keeps its own numbering.'
  } else if (!verses.length) {
    notice =
      locale === 'ar'
        ? 'هذا المرجع غير متاح في الطبعة المختارة.'
        : 'This passage is unavailable in the selected edition.'
  }
  return { verses, notice }
}

function words(value: string) {
  return fold(value)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

// Build normalized text only for chapters reached by a keyword search.
// Ordinary reading needs no second copy of the text.
const searchText = new WeakMap<Book['chapters'][number], string[]>()

/** All keywords must occur in the same verse. Allow attached Arabic and Coptic particles. */
export async function searchBible(
  query: string,
  language: BibleLanguage = 'en',
  limit = 20,
): Promise<BibleVerse[]> {
  const terms = words(query).split(' ').filter(Boolean)
  if (!terms.length || !Number.isFinite(limit) || limit < 1) return []
  const needles = terms.map((term) => (language === 'en' ? ' ' + term + ' ' : term))
  const { books } = await edition(language)
  const matches: BibleVerse[] = []
  let started = performance.now()
  for (const book of books) {
    for (const [c, verses] of book.chapters.entries()) {
      // A first search can cover 38,000 verses. Let the UI paint between batches.
      if (performance.now() - started > 16) {
        await new Promise((resolve) => setTimeout(resolve, 0))
        started = performance.now()
      }
      let index = searchText.get(verses)
      if (!index) {
        index = verses.map((text) => {
          if (!text) return ''
          if (language !== 'en') return fold(text)
          return ' ' + text.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' '
        })
        searchText.set(verses, index)
      }
      for (const [v, text] of verses.entries()) {
        if (text && needles.every((term) => index[v].includes(term))) {
          matches.push(row(book, c + 1, v + 1, text, language))
          if (matches.length >= Math.floor(limit)) return matches
        }
      }
    }
  }
  return matches
}
