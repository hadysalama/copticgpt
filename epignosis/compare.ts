import { scriptureBooks } from './scripture.ts'
import { broadCommentary, writers, namedWriters } from '../web/src/commentary.ts'
import type { Passage } from './pinecone.ts'
import { normalize, tokens } from './terms.ts'
import { asksForFathers, parseVerse } from './verses.ts'

type Comparison = { label: string; query: string; collection: string; verse?: string }

// Match the English metadata even for a question about an Arabic edition.
// Two commentary labels differ from the display titles of the WEB.
const books = new Map(
  scriptureBooks.map(({ code, aliases: [name, arabic] }) => [
    code,
    { title: code === 'Song' ? 'Song of Songs' : code === 'Wis' ? 'Wisdom of Solomon' : name, arabic },
  ]),
)
const bookNames = [...new Set([...Array.from(books.values(), ({ title }) => title), 'Psalm'])]
const bookName = new RegExp(
  '\\b(' +
    bookNames
      .sort((a, b) => b.length - a.length)
      .map((name) => name.replace(/[()]/g, '\\$&').replace(/^(\d) /, '$1\\s*'))
      .join('|') +
    ')\\b',
  'i',
)
const normalizeBook = (name: string) =>
  normalize(name)
    .replace(/^([123])\s*/, '$1 ')
    .replace(/^psalm$/, 'psalms')
    .replace(/^wisdom$/, 'wisdom of solomon')
    .replace(/^zachariah$/, 'zechariah')

export function comparisonQueries(question: string): Comparison[] {
  const q = normalize(question)
  const explicit = namedWriters(q)
  const compare = /\b(?:compare|contrast|comparison|comparing|differences?)\b|قارن|مقارن|الفرق/u.test(q)
  const commentary =
    /\b(?:commentar(?:y|ies)|commentators?|interpretations?|exegesis)\b|تفاسير|تفسير|مفسرين/u.test(q)
  const modern = /\bmodern\b|المعاصرين/u.test(q)
  if (
    !explicit.length &&
    ((!modern && !compare && !broadCommentary(q)) || !commentary || (asksForFathers(q) && !modern))
  )
    return []
  if (asksForFathers(q) && /\b(?:only|exclusively)\b|فقط/u.test(q)) return []

  const verse = parseVerse(q)
  const [code, chapter, number] = verse?.key.split('.') ?? []
  const { title = '', arabic: arabicBook } = books.get(code) ?? {}
  const ref = title ? title + ' ' + chapter + ':' + number : ''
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
    const translated = arabicBook && (label !== 'Malaty' || /\p{Script=Arabic}/u.test(q)) ? arabicBook : ''
    const keywords = [ref, translated, topic].filter(Boolean).join(' ')
    const query = [keywords.slice(0, 150), collection].filter(Boolean).join(' ')
    return { label, collection, query, verse: verse?.key }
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
