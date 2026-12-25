import { broadCommentary } from './routing.ts'
import type { Passage } from './pinecone.ts'
import { normalize, tokens } from './terms.ts'
import { asksForFathers, parseVerse } from './verses.ts'

type Comparison = { label: string; query: string; collection: string }

const writers = [
  {
    label: 'Malaty',
    collection: 'Fr. Tadros Y. Malaty',
    names: /\b(?:malat[yi]|melat[yi]|tadrou?s)\b|تادرس|ملط[يى]/u,
  },
  {
    label: 'Fekry',
    collection: 'Fr. Antonios Fekry',
    names: /\bf[ei]kr[yi]\b|(?<!\p{L})و?فكر[يى](?!\p{L})/u,
  },
  {
    label: 'Lamei',
    collection: 'Fr. Dawood Lamei',
    names: /\blam(?:ei|ie|e[’']?[iy]|[iy])\b|لا?مع[يى]/u,
  },
]

// Translate the verse parser's OSIS identifiers into the titles used by the
// library. Keep numbered books separate, even for abbreviated Arabic queries.
const books: Record<string, string> = {
  Gen: 'Genesis',
  Exod: 'Exodus',
  Lev: 'Leviticus',
  Num: 'Numbers',
  Deut: 'Deuteronomy',
  Josh: 'Joshua',
  Judg: 'Judges',
  Sam: 'Samuel',
  Kgs: 'Kings',
  Chr: 'Chronicles',
  Neh: 'Nehemiah',
  Tob: 'Tobit',
  Jdt: 'Judith',
  Esth: 'Esther',
  Macc: 'Maccabees',
  Ps: 'Psalms',
  Prov: 'Proverbs',
  Eccl: 'Ecclesiastes',
  Song: 'Song of Songs',
  Wis: 'Wisdom of Solomon',
  Sir: 'Sirach',
  Isa: 'Isaiah',
  Jer: 'Jeremiah',
  Lam: 'Lamentations',
  Bar: 'Baruch',
  Ezek: 'Ezekiel',
  Dan: 'Daniel',
  Hos: 'Hosea',
  Obad: 'Obadiah',
  Mic: 'Micah',
  Nah: 'Nahum',
  Hab: 'Habakkuk',
  Zeph: 'Zephaniah',
  Hag: 'Haggai',
  Zech: 'Zechariah',
  Mal: 'Malachi',
  Matt: 'Matthew',
  Rom: 'Romans',
  Cor: 'Corinthians',
  Gal: 'Galatians',
  Eph: 'Ephesians',
  Phil: 'Philippians',
  Col: 'Colossians',
  Thess: 'Thessalonians',
  Tim: 'Timothy',
  Phlm: 'Philemon',
  Heb: 'Hebrews',
  Jas: 'James',
  Pet: 'Peter',
  Rev: 'Revelation',
}
const arabic: Record<string, string> = {
  Genesis: 'التكوين',
  Exodus: 'الخروج',
  Psalms: 'المزامير',
  Isaiah: 'إشعياء',
  Matthew: 'متى',
  Mark: 'مرقس',
  Luke: 'لوقا',
  John: 'يوحنا',
  Acts: 'أعمال',
  Romans: 'رومية',
  Corinthians: 'كورنثوس',
  Revelation: 'رؤيا',
}
const bookNames = [
  ...new Set([
    ...Object.values(books),
    ...Object.keys(arabic),
    'Ezra',
    'Ruth',
    'Job',
    'Jonah',
    'Joel',
    'Amos',
    'Jude',
    'Titus',
    'Psalm',
  ]),
]
const bookName = new RegExp('\\b([123]\\s*)?(' + bookNames.join('|') + ')\\b', 'i')
const normalizeBook = (name: string) =>
  normalize(name)
    .replace(/^([123])\s*/, '$1 ')
    .replace(/^psalm$/, 'psalms')
    .replace(/^wisdom$/, 'wisdom of solomon')
    .replace(/^zachariah$/, 'zechariah')

function bookTitle(code: string) {
  const base = code.replace(/^\d/, '')
  return (base === code ? '' : code[0] + ' ') + (books[base] ?? base)
}

export function comparisonQueries(question: string): Comparison[] {
  const q = normalize(question).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
  const explicit = writers
    .filter((w) => w.names.test(q))
    .sort((a, b) => q.search(a.names) - q.search(b.names))
  const compare = /\b(?:compare|contrast|comparison|comparing|differences?)\b|قارن|مقارن|الفرق/u.test(q)
  const commentary =
    /\b(?:commentar(?:y|ies)|commentators?|interpretations?|exegesis)\b|تفاسير|تفسير|مفسرين/u.test(q)
  const modern = /\bmodern\b|المعاصرين/u.test(q)
  if (
    !explicit.length &&
    ((!compare && !broadCommentary(q)) || !commentary || (asksForFathers(q) && !modern))
  )
    return []
  if (asksForFathers(q) && /\b(?:only|exclusively)\b|فقط/u.test(q)) return []

  const verse = parseVerse(q)
  const [code, chapter, number] = verse?.key.split('.') ?? []
  const title = code ? bookTitle(code) : ''
  const ref = title ? title + ' ' + chapter + ':' + number : ''
  const arabicBook = arabic[title.replace(/^\d /, '')]
  // Do not repeat a reference as loose BM25 terms. Keep surrounding subject
  // words, such as "sin leading to death", for relevant passage ranking.
  const context = q.replace(/تادرس يعقوب/g, 'تادرس')
  const terms = tokens(context).filter(
    (word) =>
      !writers.some((w) => w.names.test(word)) &&
      !/^(?:fr|father|fathers|yaco?ub|antonios|dawood|compare|contrast|vs|versus|commentaries|commentary|interpretation|interpretations|قارن|بين|تفسير|تفاسير|و?أنطونيوس|و?داود|أبونا)$/u.test(
        word,
      ),
  )
  const other = new Set(tokens(ref + ' ' + (arabicBook ?? '')))
  const topic = terms
    .filter((word) => !other.has(word))
    .slice(0, 12)
    .join(' ')
  // Titles in the multilingual index are English even for Arabic editions.
  return (explicit.length ? explicit : writers).map(({ label, collection }) => {
    const translated =
      arabicBook && (label !== 'Malaty' || /\p{Script=Arabic}/u.test(q))
        ? title.replace(/[^\d ].*$/, arabicBook)
        : ''
    const keywords = [ref, translated, topic].filter(Boolean).join(' ')
    const query = [keywords.slice(0, 150), collection].filter(Boolean).join(' ')
    return { label, collection, query }
  })
}

export function matchesCommentary(request: Comparison, title: string): boolean {
  const [collection, work] = title.split(' · ')
  if (collection !== request.collection || !work) return false
  const match = bookName.exec(request.query)
  if (!match) return true
  const book = normalizeBook(match[0])
  const named = normalizeBook(work.replace(/ \(Arabic\)$/, '').replace(/ (?:[pv]\d+|Intro)$/, ''))
  if (named === book) return true
  if (named === '1 john 2 john 3 john') return /^[123] john$/.test(book)
  // The combined Gospel volumes do not have a documented per-volume split.
  return (
    request.label === 'Fekry' &&
    /^gospels, part [1-4]$/.test(named) &&
    /^(matthew|mark|luke|john)$/.test(book)
  )
}

export function comparisonPassages(
  queries: ReturnType<typeof comparisonQueries>,
  hits: Passage[][],
): Passage[] {
  // Each result bucket belongs to a single search. Retain each writer's
  // ranking within a match type and take one source per writer first.
  const buckets = queries.map((request, i) => {
    const candidates = (hits[i] ?? []).filter(
      (hit) => hit.text.trim() && matchesCommentary(request, hit.source),
    )
    const numbers = /\b(\d+):(\d+)\b/.exec(request.query)
    if (!numbers) return candidates
    // Prefer explicit verse markers across both scripts. Authors may also
    // quote the verse without a marker, so keep the remaining evidence.
    const marker = new RegExp('(?<!\\d)' + numbers[1] + '\\s*[:.]\\s*' + numbers[2] + '(?!\\d)')
    const direct = (p: Passage) => Number(marker.test(normalize(p.text)))
    return candidates.sort((a, b) => direct(b) - direct(a))
  })
  const result: Passage[] = []
  for (let rank = 0; buckets.some((b) => rank < b.length); rank++) {
    for (const bucket of buckets) {
      const hit = bucket[rank]
      if (hit && !result.some((p) => p.source === hit.source)) result.push(hit)
      if (result.length === 5) return result
    }
  }
  return result
}
