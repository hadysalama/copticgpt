import index from './synaxarium.json' with { type: 'json' }
import { normalize } from './terms.ts'
import type { Passage } from './pinecone.ts'

const coptic = [
  'Tout Tut Tute Thout Thoth توت',
  'Baba Babah Paopi Paope بابه بابا',
  'Hathor Hatour Hator Hatur هاتور',
  'Kiahk Kiyahk Kihak Kiak Khoiak كيهك كياك',
  'Toba Tubah Touba Tobi Tybi طوبه طوبة',
  'Amshir Meshir Mechir أمشير امشير',
  'Baramhat Paremhat Phamenoth برمهات',
  'Baramouda Baramoudah Baramuda Paremoude برموده برمودة',
  'Bashans Bashens Pashons بشنس',
  'Baouna Baounah Paoni Paone Baona بؤونه بؤونة بئونة',
  'Abib Apip Epip أبيب ابيب',
  'Mesra Misra Mesori Mesore مسرى مسري',
  'El-Nasi Nasi Nasie Nasye Nasii PiKogiEnavot النسيء النسي النسئ',
].map((m) => m.split(' '))
const gregorian = [
  'January Jan يناير',
  'February Feb فبراير',
  'March Mar مارس',
  'April Apr أبريل ابريل',
  'May مايو',
  'June Jun يونيو',
  'July Jul يوليو',
  'August Aug أغسطس اغسطس',
  'September Sept Sep سبتمبر',
  'October Oct أكتوبر اكتوبر',
  'November Nov نوفمبر',
  'December Dec ديسمبر',
].map((m) => m.split(' '))
const calendar = new Intl.DateTimeFormat('en-u-ca-coptic', {
  month: 'numeric',
  day: 'numeric',
  timeZone: 'UTC',
})
const labels = index.days.map((_, i) => (1 + (i % 30)) + ' ' + coptic[Math.floor(i / 30)][0])

function copticIndex(date: Date) {
  if (!Number.isFinite(date.getTime())) return
  const parts = calendar.formatToParts(date)
  const month = Number(parts.find((p) => p.type === 'month')?.value)
  const day = Number(parts.find((p) => p.type === 'day')?.value)
  return (month - 1) * 30 + day - 1
}

function solarDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return
  return copticIndex(date)
}

function namedDate(q: string) {
  const words = q
    .replace(/(\d)(?:st|nd|rd|th)\b/g, '$1')
    .replace(/\bel nasi\b/g, 'el-nasi')
    .replace(/\bof\b/g, ' ')
    .match(/[\p{L}-]+|\d+/gu) ?? []
  for (const [i, word] of words.entries()) {
    const month = [...coptic, ...gregorian].findIndex((names) =>
      names.some((name) => name.toLowerCase() === word),
    )
    if (month < 0) continue
    const reversed = /^\d{1,2}$/.test(words[i - 1])
    const n = words[reversed ? i - 1 : i + 1]
    if (!/^\d{1,2}$/.test(n)) continue
    const year = words[reversed ? i + 1 : i + 2]
    return { month, day: +n, year: /^\d{4}$/.test(year) ? +year : undefined }
  }
}

function resolveDay(q: string, now: Date) {
  const request = /\b(?:synaxari(?:um|on|a)|synexarium|synaxar|synaxaire)\b|سنكسار/u.test(q)
  if (!request && !/\b(?:saints?|commemorat\w*|martyrs?|feasts?)\b|قديس|شهيد|شهداء|تذكار|نحتفل/u.test(q))
    return
  const iso = /\b(\d{4})-(\d\d?)-(\d\d?)\b/.exec(q)
  if (iso) return solarDate(+iso[1], +iso[2], +iso[3])
  const named = namedDate(q)
  if (named) {
    const { month, day, year } = named
    if (month >= coptic.length) return solarDate(year ?? now.getUTCFullYear(), month - coptic.length + 1, day)
    if (day < 1 || day > (month === 12 ? 6 : 30)) return
    if (month === 12 && day === 6 && year !== undefined && year % 4 !== 3) return
    return month * 30 + day - 1
  }
  // Don't replace an unrecognized date or a general question with today's entry.
  if (/\d/.test(q)) return
  const relative = /\b(today|tomorrow|yesterday)\b|اليوم|غدا?|أمس|امس/u.exec(q)?.[0]
  if (!relative && !/^(?:the )?(?:synaxarium|synaxarion|synexarium|السنكسار)\??$/.test(q)) return
  const offset = !relative || relative === 'today' || relative === 'اليوم'
    ? 0
    : /tomorrow|غد/u.test(relative) ? 1 : -1
  return copticIndex(new Date(now.getTime() + offset * 86400000))
}

type Day = { label: string; entries: [string, number, string][] }

export function synaxariumDay(q: string, now = new Date()): Day | undefined {
  const n = resolveDay(normalize(q).trim(), now)
  if (n === undefined || !index.days[n]) return
  const entries: Day['entries'] = []
  const seen = new Set<string>()
  for (const [group, , page] of index.days[n]) {
    const key = group + '/' + page
    if (!seen.has(key)) entries.push([index.ids[group], page, ''])
    seen.add(key)
  }
  return { label: labels[n], entries }
}

export function dayReadings(day: Day, docs: Record<string, Record<string, unknown>>): Passage[] {
  const slices = index.days[labels.indexOf(day.label)]
  if (!slices) return []
  const pages = new Map<number, string[]>()
  const missing = new Set<number>()
  for (const [group, part, page, start, end] of slices) {
    const doc = docs[index.ids[group]]
    if (doc?.title !== 'Coptic Synaxarium' || typeof doc.body !== 'string' || typeof doc.locations !== 'string') {
      missing.add(page)
      continue
    }
    try {
      const locations: unknown = JSON.parse(doc.locations)
      const paragraphs = doc.body.split('\n')
      const text = paragraphs[part]
      if (!Array.isArray(locations) || locations.length !== paragraphs.length ||
          locations[part] !== 'p. ' + page || !text || end > text.length) {
        missing.add(page)
        continue
      }
      const pieces = pages.get(page) ?? []
      pieces.push(text.slice(start, end).trim())
      pages.set(page, pieces)
    } catch {
      missing.add(page)
    }
  }
  return [...pages].flatMap(([page, pieces]) => {
    const text = pieces.join(' ').trim()
    if (missing.has(page) || !text) return []
    return [{ source: 'Coptic Synaxarium · p. ' + page, text }]
  })
}
