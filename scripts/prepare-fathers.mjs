// node scripts/prepare-fathers.mjs
// Public bibliography for the ANF and NPNF series at https://www.ccel.org/fathers.html.
// ccel-works.json maps the CCEL section roots in the selected works to display
// titles, including uncertain attributions and correspondence collections.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import bibliography from './ccel-works.json' with { type: 'json' }

const root = new URL('../', import.meta.url)
const packed = (name) => JSON.parse(gunzipSync(readFileSync(new URL(name, root))))
const source = packed('epignosis/verses.json.gz')
const { books: english } = packed('web/public/bible/en.json.gz')
const { books: arabic } = packed('web/public/bible/ar.json.gz')
const byName = new Map()
for (const book of english) {
  for (const name of [book.code, ...book.aliases]) byName.set(name.replace(/[ .]/g, '').toLowerCase(), book)
}

// The gospel and its numbered letters have different OSIS names. Keep the
// separate names of the Greek additions in CCEL, including Susanna and Bel.
const additions = {
  Sus: ['Susanna', 'سوسنة', 13],
  Bel: ['Bel and the Dragon', 'بيل والتنين', 14],
  PrAzar: ['Prayer of Azariah', 'صلاة عزريا', 3],
}
const daniel = english.find((book) => book.code === 'DNG')
const books = {}
const works = []
const sections = []
const sectionIds = new Map()
const refs = {}
for (const [key, records] of Object.entries(source)) {
  const match = /^([1-4]?[A-Za-z]+)\.([1-9]\d{0,2})\.([1-9]\d{0,2})$/.exec(key)
  if (!match) throw Error('Invalid Scripture reference')
  const [, code, chapter, verse] = match
  if (!books[code]) {
    const addition = additions[code]
    if (addition) {
      books[code] = [[addition[0], addition[1]], [daniel.chapters[addition[2] - 1].length]]
    } else {
      const book = byName.get(code.toLowerCase())
      if (!book) throw Error('Missing book alias for ' + code)
      const other = arabic.find((b) => b.code === book.code)
      // Omit impossible references in the upstream index. Respect the chapter
      // lengths of both offline editions rather than renumbering the Psalms.
      const lengths = book.chapters.map((c, i) => Math.max(c.length, other?.chapters[i]?.length ?? 0))
      if (code === 'Dan') lengths.push(...daniel.chapters.slice(12).map((c) => c.length))
      books[code] = [[...book.aliases, book.code], lengths]
    }
  }
  if (+verse > (books[code][1][+chapter - 1] ?? 0)) continue
  const pairs = []
  const seen = new Set()
  // Never serialize the input record identifier, local filename, text or URL.
  // Only validated CCEL section names may become public link targets.
  for (const [, page, section] of records) {
    if (
      !Number.isSafeInteger(page) || page <= 0 || page > 999 ||
      !/^(?:anf0[1-9]|npnf[12](?:0[1-9]|1[0-4]))(?:\.[a-zA-Z0-9_]+)+$/.test(section)
    ) throw Error('Unexpected CCEL page or section')
    if (!sectionIds.has(section)) {
      let parent = section
      while (parent.includes('.') && !Object.hasOwn(bibliography, parent)) {
        parent = parent.slice(0, parent.lastIndexOf('.'))
      }
      const title = bibliography[parent]
      if (!title || !/ · (?:ANF [1-9]|NPNF II?\.\d+)$/.test(title)) throw Error('Missing work for ' + section)
      let work = works.indexOf(title)
      if (work < 0) work = works.push(title) - 1
      sectionIds.set(section, sections.push([work, section]) - 1)
    }
    const id = sectionIds.get(section)
    const pageKey = id + ':' + page
    if (!seen.has(pageKey)) pairs.push(id, page)
    seen.add(pageKey)
  }
  if (pairs.length) refs[key] = pairs
}
const json = JSON.stringify({ books, works, sections, refs })
if (/[a-f\d]{24}|https?:|[\\/]|\.local|\.(?:xml|txt|pdf|docx)\b|pinecone/i.test(json)) {
  throw Error('Unexpected non-bibliographic data')
}
const bytes = gzipSync(json, { level: 9 })
if (bytes.length >= 2_000_000) throw Error('Offline patristics index is too large')
writeFileSync(new URL('web/public/bible/fathers.json.gz', root), bytes)
const citations = Object.values(refs).reduce((n, pairs) => n + pairs.length / 2, 0)
console.log({ verses: Object.keys(refs).length, citations, works: works.length, bytes: bytes.length })
