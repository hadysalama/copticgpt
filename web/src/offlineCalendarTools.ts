import type { Turn } from './library.ts'
import { dayTopics } from './synaxariumTopics.ts'

export type CopticDate = { year: number; month: number; day: number }

const coptic = [
  'Tout توت Tut Tute Thout Thoth',
  'Baba بابه Babah Paopi Paope بابا بابة',
  'Hathor هاتور Hatour Hator Hatur',
  'Kiahk كيهك Kiyahk Kihak Kiak Khoiak كياك',
  'Toba طوبة Tubah Touba Tobi Tybi طوبه',
  'Amshir أمشير Meshir Mechir',
  'Baramhat برمهات Paremhat Phamenoth',
  'Baramouda برمودة Baramoudah Baramuda Paremoude برموده',
  'Bashans بشنس Bashens Pashons',
  'Baouna بؤونة Baounah Paoni Paone Baona بؤونه بئونة',
  'Abib أبيب Apip Epip',
  'Mesra مسرى Misra Mesori Mesore مسري',
  'El-Nasi النسيء Nasi Nasie Nasye Nasii PiKogiEnavot النسي النسئ',
].map((m) => m.split(' '))
export const copticMonths = coptic.map(([name]) => name)
const gregorian = [
  'January Jan يناير',
  'February Feb فبراير',
  'March Mar مارس',
  'April Apr ابريل',
  'May مايو',
  'June Jun يونيو',
  'July Jul يوليو',
  'August Aug اغسطس',
  'September Sept Sep سبتمبر',
  'October Oct اكتوبر',
  'November Nov نوفمبر',
  'December Dec ديسمبر',
]

// The Coptic epoch in the proleptic Gregorian calendar. Only civil days enter
// this arithmetic. UTC supplies a stable day count across DST changes.
const epoch = Date.UTC(284, 7, 29)
const dayMs = 86_400_000
const lastDay = Date.UTC(9999, 11, 31)
const firstDay = (year: number) => (year - 1) * 365 + Math.floor(year / 4)

export function localDay(date = new Date(), offset = 0) {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + offset))
    .toISOString()
    .slice(0, 10)
}

export function gregorianToCoptic(iso: string): CopticDate | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return
  const day = Date.parse(iso + 'T00:00:00Z')
  if (!Number.isFinite(day) || day < epoch || new Date(day).toISOString().slice(0, 10) !== iso) return
  const elapsed = (day - epoch) / dayMs
  // The extra day is in the third year of each four-year cycle.
  const year = Math.floor((4 * elapsed + 1463) / 1461)
  const index = elapsed - firstDay(year)
  return { year, month: 1 + Math.floor(index / 30), day: 1 + (index % 30) }
}

export function copticToGregorian({ year, month, day }: CopticDate): string | undefined {
  if (![year, month, day].every(Number.isInteger) || year < 1 || month < 1 || month > 13) return
  if (day < 1 || day > (month === 13 ? (year % 4 === 3 ? 6 : 5) : 30)) return
  const ms = epoch + (firstDay(year) + 30 * (month - 1) + day - 1) * dayMs
  if (ms <= lastDay) return new Date(ms).toISOString().slice(0, 10)
}

export function formatCoptic({ year, month, day }: CopticDate, arabic = false) {
  return [day, coptic[month - 1][arabic ? 1 : 0], year, arabic ? 'للشهداء' : 'AM'].join(' ')
}

export function synaxariumTopic({ month, day }: CopticDate) {
  const [topic, pages] = dayTopics[(month - 1) * 30 + day - 1]
  return { topic, pages }
}

// Traditional times from https://copticchurch.net/liturgy/agpeya/.
// The Scripture references relate to the themes, not the appointed readings.
export const agpeyaHours = [
  {
    name: 'First Hour · Prime',
    when: 'Around 6 am, on waking',
    theme: 'The Resurrection',
    ref: 'Luke 24:1–6',
    ar: 'صلاة باكر',
    time: 'عند الاستيقاظ، نحو السادسة صباحًا',
    match: /^(?:(?:first|1st) hour|prime|matins|باكر|الساعة الاولي|الساعة الاولى)$/,
  },
  {
    name: 'Third Hour',
    when: 'Around 9 am',
    theme: 'The Holy Spirit at Pentecost',
    ref: 'Acts 2:1–4',
    ar: 'صلاة الساعة الثالثة',
    time: 'نحو التاسعة صباحًا',
    match: /^(?:(?:third|3rd) hour|الساعة الثالثة)$/,
  },
  {
    name: 'Sixth Hour',
    when: 'Around noon',
    theme: 'Christ on the Cross',
    ref: 'Matthew 27:33–35',
    ar: 'صلاة الساعة السادسة',
    time: 'نحو الظهر',
    match: /^(?:(?:sixth|6th) hour|الساعة السادسة)$/,
  },
  {
    name: 'Ninth Hour',
    when: 'Around 3 pm',
    theme: 'The death of Christ',
    ref: 'Luke 23:43–46',
    ar: 'صلاة الساعة التاسعة',
    time: 'نحو الثالثة عصرًا',
    match: /^(?:(?:ninth|9th) hour|الساعة التاسعة)$/,
  },
  {
    name: 'Eleventh Hour · Vespers',
    when: 'Around 5 pm, at sunset',
    theme: 'Taking Christ down from the Cross',
    ref: 'John 19:38–39',
    ar: 'صلاة الغروب',
    time: 'عند الغروب، نحو الخامسة مساءً',
    match: /^(?:(?:eleventh|11th) hour|vespers|الغروب|الساعة الحادية عشرة)$/,
  },
  {
    name: 'Twelfth Hour · Compline',
    when: 'Around 6 pm or before sleep',
    theme: 'The burial of Christ',
    ref: 'Mark 15:46',
    ar: 'صلاة النوم',
    time: 'قبل النوم أو نحو السادسة مساءً',
    match: /^(?:(?:twelfth|12th) hour|compline|النوم|الساعة الثانية عشرة)$/,
  },
  {
    name: 'Midnight Prayer',
    when: 'In three watches before dawn',
    theme: 'Jesus prays in Gethsemane',
    ref: 'Matthew 26:36–46',
    ar: 'صلاة نصف الليل',
    time: 'ثلاث خدمات قبل الفجر',
    match: /^(?:midnight|نصف الليل)$/,
  },
]

export function normalizeDigits(text: string) {
  return text.normalize('NFKC').replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
}

function normalize(text: string) {
  return normalizeDigits(text)
    .toLowerCase()
    .replace(/[إأآ]/g, 'ا')
    .replace(/[\u064B-\u065F\u0670ـ]/g, '')
    .replace(/['’]s\b/g, '')
    .replace(/\bel nasi\b/g, 'el-nasi')
    .replace(/[؟?.,،!]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function hourAnswer(question: string, q: string, arabic: boolean): Turn | undefined {
  const request =
    /^(?:when (?:do (?:we|i)|should i) pray|(?:how do (?:we|i) )?pray|(?:what time|when) is|متى (?:نصلي|اصلي|تصلى|موعد)|ما (?:موعد|وقت)) (?:the |صلاة )?(.+?)(?: prayer)?$/.exec(
      q,
    )
  const hour = request && agpeyaHours.find((h) => h.match.test(request[1]))
  if (!hour) return
  return {
    kind: 'Offline',
    question,
    model: 'Agpeya',
    answer: arabic
      ? hour.ar + ' · ' + hour.time + '.'
      : hour.name + ' · ' + hour.when + '.\n\n' + hour.theme + ' · ' + hour.ref + '.',
    sources: [arabic ? 'الأجبية' : 'Agpeya · Book of Hours'],
    links: ['https://copticchurch.net/liturgy/agpeya/'],
  }
}

const monthByName = new Map<string, number>()
;[...coptic, ...gregorian.map((m) => m.split(' '))].forEach((aliases, month) => {
  for (const name of aliases) monthByName.set(normalize(name), month)
})
const calendarWords =
  /^(?:coptic|gregorian|date|calendar|قبطي|القبطي|ميلادي|الميلادي|تاريخ|التاريخ|بالتقويم|التقويم|بالقبطي|بالميلادي)$/
const topicWords =
  /^(?:synaxari(?:um|on|a)|synexarium|synaxar|saints?|commemorat(?:e|ed|ion|ions)|السنكسار|سنكسار|قديس|قديسي|القديس|القديسين|القديسون|تذكار|نحتفل)$/
const filler =
  /^(?:what|which|who|is|are|do|we|on|from|for|the|to|of|in|convert|please|show|me|give|tell|day|a|am|ما|هو|هي|من|هم|في|حول|الى|لي|يوم|كم|ماهو|اعرض|للشهداء)$/

// Consume one unambiguous date. Unrecognized dates must never silently fall back to today.
function parseDate(words: string[], today: Date): string | undefined {
  for (const [index, word] of words.entries()) {
    if (/^(today|tomorrow|yesterday|اليوم|غد|غدا|امس)$/.test(word)) {
      words.splice(index, 1)
      return localDay(today, /tomorrow|غد/.test(word) ? 1 : /yesterday|امس/.test(word) ? -1 : 0)
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(word)) return words.splice(index, 1)[0]
    const month = monthByName.get(word)
    if (month === undefined) continue
    const dayFirst = /^\d{1,2}$/.test(words[index - 1])
    const start = index - (dayFirst ? 1 : 0)
    const day = words[dayFirst ? start : start + 1]
    if (!/^\d{1,2}$/.test(day)) continue
    const year = /^\d{1,4}$/.test(words[start + 2]) ? +words[start + 2] : undefined
    words.splice(start, year === undefined ? 2 : 3)
    if (month < 13)
      return copticToGregorian({
        year: year ?? gregorianToCoptic(localDay(today))?.year ?? 0,
        month: month + 1,
        day: +day,
      })
    return [
      String(year ?? today.getFullYear()).padStart(4, '0'),
      String(month - 12).padStart(2, '0'),
      day.padStart(2, '0'),
    ].join('-')
  }
}

export function calendarAnswer(question: string, today = new Date()): Turn | undefined {
  if (!question || question.length > 180 || !Number.isFinite(today.getTime())) return
  const q = normalize(question)
  const arabic = /[\u0621-\u064a]/.test(q)
  const hour = hourAnswer(question, q, arabic)
  if (hour) return hour
  const words = q
    .replace(/(\d)(?:st|nd|rd|th)\b/g, '$1')
    .replace(/(\d) of /g, '$1 ')
    .split(' ')
  const iso = /^(?:coptic date|التاريخ القبطي|synaxarium|السنكسار)$/.test(q)
    ? localDay(today)
    : parseDate(words, today)
  if (!iso || !words.every((word) => calendarWords.test(word) || topicWords.test(word) || filler.test(word)))
    return
  const topicRequested = words.some((w) => topicWords.test(w))
  if (
    !topicRequested &&
    !words.some((w) => calendarWords.test(w)) &&
    !q.startsWith('convert ') &&
    !q.startsWith('حول ')
  )
    return
  const date = gregorianToCoptic(iso)
  if (!date) return
  const turn: Turn = {
    kind: 'Offline',
    question,
    model: 'Coptic calendar',
    answer: formatCoptic(date, arabic) + (arabic ? ' يوافق ' : ' corresponds to ') + iso + '.',
    sources: [arabic ? 'التقويم القبطي' : 'Coptic calendar'],
    links: ['https://copticchurch.net/calendar'],
  }
  if (topicRequested) {
    const { topic, pages } = synaxariumTopic(date)
    turn.answer +=
      '\n\n' +
      (arabic ? 'من موضوعات السنكسار لهذا اليوم' : 'One Synaxarium topic for this date') +
      ' · ' +
      topic +
      '.'
    turn.sources.push((arabic ? 'السنكسار · ص ' : 'Coptic Synaxarium · p. ') + pages)
    turn.links?.push('https://copticchurch.net/synaxarium/' + date.month + '_' + date.day)
  }
  return turn
}
