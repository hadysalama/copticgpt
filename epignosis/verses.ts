import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { normalize } from './terms.ts'
import type { Passage } from './pinecone.ts'
import { scriptureBooks } from './scripture.ts'
import { normalizeBookNumbers } from '../web/src/bookNumbers.ts'

// Keep different spellings of a book together without changing the text
// shown in a source or the natural language used for the full-text query.
function fold(value: string) {
  return normalize(value)
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
}

const aliases = new Map<string, string>()
// Standalone CCEL names for the additions to Daniel.
const additions = [
  { code: 'Sus', aliases: ['Susanna', 'سوسنة'] },
  { code: 'Bel', aliases: ['Bel and the Dragon', 'بيل والتنين'] },
  { code: 'PrAzar', aliases: ['Prayer of Azariah', 'صلاة عزريا'] },
]
for (const book of [...scriptureBooks, ...additions]) {
  for (const name of [book.code, ...book.aliases]) {
    const key = fold(name).replace(/[.\s()]/g, '')
    // These short forms are also common words before a time of day.
    if (!/^(?:am|في|هو|لا|اي|ام)$/.test(key)) aliases.set(key, book.code)
  }
}

// Match a full book immediately before the verse, longest first. This keeps
// "1 John" separate from "John" even when a user mixes languages or digits.
const address = /(?<!\d)(\d{1,3})\s*[:.]\s*(\d{1,3})(?!\d)/gu
export function parseVerse(question: string) {
  const normalized = fold(normalizeBookNumbers(question))
    .replace(/\b(first|1st|i)\s+/g, '1 ')
    .replace(/\b(second|2nd|ii)\s+/g, '2 ')
    .replace(/\b(third|3rd|iii)\s+/g, '3 ')
    .replace(/\b(fourth|4th|iv)\s+/g, '4 ')
  for (const match of normalized.matchAll(address)) {
    const chapter = Number(match[1])
    const verse = Number(match[2])
    if (!chapter || !verse) continue
    const prefix = normalized
      .slice(Math.max(0, match.index - 120), match.index)
      .replace(/[\s.)]+$/gu, '')
      .match(/[\p{L}\p{N}\s(]+$/u)?.[0]
      .trim()
    if (!prefix) continue
    const words = prefix.replaceAll('(', ' ').split(/\s+/).slice(-8)
    for (let i = 0; i < words.length; i++) {
      const book = aliases.get(words.slice(i).join(''))
      if (!book) continue
      // An unrecognized ordinal must never turn into a Gospel lookup.
      if (i && /^\d+(?:st|nd|rd|th)?$/.test(words[i - 1]) && !/^\d/.test(book)) break
      if (chapter > 1 && ['Obad', 'Phlm', '2John', '3John', 'Jude'].includes(book)) break
      return {
        key: [book, chapter, verse].join('.'),
        label: book.replace(/^(\d)/, '$1 ') + ' ' + chapter + ':' + verse,
      }
    }
  }
}

export function asksForFathers(question: string) {
  return /\b(ecfs?|(?:church|early|holy|apostolic|desert) fathers?|fathers|patristic\w*|catena(?:bible)?|new advent|augustine|ambrose|athanasius|cyril|chrysostom|origen|clement|tertullian|jerome|gregory|basil)\b|الآباء|الاباء|آبائي|pères de l.église|padres de la iglesia/i.test(
    question,
  )
}
type Mapping = [id: string, page: number, section: string]
let refs: Record<string, Mapping[]> | undefined
export function references(key: string) {
  refs ??= JSON.parse(gunzipSync(readFileSync('epignosis/verses.json.gz')).toString('utf8'))
  return refs?.[key] ?? []
}
type Document = Record<string, unknown>
export function passagesFromPages(rows: Mapping[], docs: Record<string, Document>, question: string) {
  const passages: Passage[] = []
  const seen = new Set<string>()
  for (const [id, page, section] of rows) {
    const d = docs[id]
    if (!d || typeof d.title !== 'string' || typeof d.locations !== 'string' || typeof d.body !== 'string')
      continue
    const location = 'p. ' + page
    const source = d.title + ' · ' + location
    if (seen.has(source)) continue
    const positions: unknown = JSON.parse(d.locations)
    if (!Array.isArray(positions)) continue
    const parts = d.body.split('\n').filter((_, i) => positions[i] === location)
    if (!parts.length) continue
    const volume = section.split('.')[0]
    const url = /^(?:anf|npnf)\d+\.[a-z0-9.]+$/i.test(section)
      ? 'https://ccel.org/ccel/schaff/' + volume + '/' + section + '.html'
      : undefined
    seen.add(source)
    passages.push({ source, text: parts.join(' ').slice(0, 5500), url })
  }
  // Prefer the requested writer and avoid filling all slots with the same work.
  const score = (p: Passage) =>
    p.source
      .split(' · ')[0]
      .split(' ')
      .some((w) => w.length > 3 && w !== 'John' && normalize(question).includes(normalize(w)))
      ? 1
      : 0
  passages.sort((a, b) => score(b) - score(a))
  const authors = new Set<string>()
  const rest: Passage[] = []
  const distinct = passages.filter((p) => {
    const name = p.source.split(' · ')[0]
    if (authors.has(name)) {
      rest.push(p)
      return false
    }
    authors.add(name)
    return true
  })
  return [...distinct, ...rest].slice(0, 5)
}
