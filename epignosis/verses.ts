import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { normalize } from './terms.ts'
import type { Passage } from './pinecone.ts'

// OSIS abbreviations match the Scripture references in the CCEL editions.
// Longest match first preserves the distinction between John and 1 John.
const names = [
  '1Esd 1Esdras',
  '2Esd 2Esdras',
  '3Macc 3Maccabees',
  'Bel',
  'Sus Susanna',
  'PrAzar',
  'Gen Genesis Ge Gn تكوين التكوين',
  'Exod Exodus Ex خروج الخروج',
  'Lev Leviticus Lv',
  'Num Numbers Nm',
  'Deut Deuteronomy Dt',
  'Josh Joshua Jos',
  'Judg Judges Jdg',
  'Ruth Ru',
  '1Sam 1Samuel',
  '2Sam 2Samuel',
  '1Kgs 1Kings 1Ki',
  '2Kgs 2Kings 2Ki',
  '1Chr 1Chronicles 1Ch',
  '2Chr 2Chronicles 2Ch',
  'Ezra',
  'Neh Nehemiah',
  'Tob Tobit',
  'Jdt Judith',
  'Esth Esther',
  '1Macc 1Maccabees',
  '2Macc 2Maccabees',
  'Job',
  'Ps Psalms Psalm Psa Pss مزمور المزامير مز',
  'Prov Proverbs Prv',
  'Eccl Ecclesiastes',
  'Song SongofSongs SongofSolomon',
  'Wis Wisdom',
  'Sir Sirach',
  'Isa Isaiah Is إشعياء اشعياء',
  'Jer Jeremiah',
  'Lam Lamentations',
  'Bar Baruch',
  'Ezek Ezekiel Eze',
  'Dan Daniel',
  'Hos Hosea',
  'Joel',
  'Amos',
  'Obad Obadiah',
  'Jonah',
  'Mic Micah',
  'Nah Nahum',
  'Hab Habakkuk',
  'Zeph Zephaniah',
  'Hag Haggai',
  'Zech Zechariah',
  'Mal Malachi',
  'Matt Matthew Mt متى مت',
  'Mark Mk Mr مرقس مر',
  'Luke Lk لو لوقا',
  'John Jn Jhn يوحنا يو',
  'Acts Act أع أعمال',
  'Rom Romans Ro رو رومية',
  '1Cor 1Corinthians 1Co 1كو 1كورنثوس',
  '2Cor 2Corinthians 2Co 2كو 2كورنثوس',
  'Gal Galatians',
  'Eph Ephesians',
  'Phil Philippians Php',
  'Col Colossians',
  '1Thess 1Thessalonians 1Th',
  '2Thess 2Thessalonians 2Th',
  '1Tim 1Timothy 1Ti',
  '2Tim 2Timothy 2Ti',
  'Titus Tit',
  'Phlm Philemon',
  'Heb Hebrews',
  'Jas James Jam',
  '1Pet 1Peter 1Pt 1Pe',
  '2Pet 2Peter 2Pt 2Pe',
  '1John 1Jn 1Jhn 1يوحنا 1يو',
  '2John 2Jn 2Jhn 2يوحنا 2يو',
  '3John 3Jn 3Jhn 3يوحنا 3يو',
  'Jude',
  'Rev Revelation Apocalypse رؤيا رؤ',
]
const aliases = new Map<string, string>()
for (const line of names) {
  const [code, ...rest] = line.split(' ')
  for (const name of [code, ...rest]) aliases.set(normalize(name), code)
}
const reference = new RegExp(
  '(?<![\\p{L}\\p{N}])(' +
    [...aliases.keys()]
      .sort((a, b) => b.length - a.length)
      .map((n) => n.replace(/^([123])/, '$1\\s*'))
      .join('|') +
    ')\\.?\\s*(\\d{1,3})\\s*[:.]\\s*(\\d{1,3})(?!\\d)',
  'u',
)
export function parseVerse(question: string) {
  const normalized = normalize(question)
    .replace(/\b(first|1st|i)\s+/g, '1 ')
    .replace(/\b(second|2nd|ii)\s+/g, '2 ')
    .replace(/\b(third|3rd|iii)\s+/g, '3 ')
    .replace(/يوحنا (?:الأولى|الاولى)/g, '1يوحنا')
    .replace(/song of (songs|solomon)/g, 'songof$1')
  const m = reference.exec(normalized)
  if (!m || !Number(m[2]) || !Number(m[3])) return
  const book = aliases.get(m[1].replace(/\s/g, ''))!
  return {
    key: [book, +m[2], +m[3]].join('.'),
    label: book.replace(/^(\d)/, '$1 ') + ' ' + Number(m[2]) + ':' + Number(m[3]),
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
