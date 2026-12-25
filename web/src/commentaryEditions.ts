import { namedWriters } from './commentary.ts'

// St-Takla's two 2017 indexes link to these exact chapter paths. The chapter
// limits are also the limits of the links checked against those indexes.
const stTakla =
  'https://st-takla.org/pub_Bible-Interpretations/Holy-Bible-Tafsir-01-Old-Testament/Father-Tadros-Yacoub-Malaty/'
const editions = [
  {
    en: 'Tobit',
    ar: 'طوبيت',
    aliases: /(^|[^\p{L}\p{N}])(?:tobit|tobias|[ول]?(?:طوبيت|طوبيا)|(?:tob|طو)(?=\.?\s*\d))(?!\p{L})/gu,
    lastChapter: 14,
    path: '17-Sefr-Tobit/Tafseer-Sefr-Tobia',
  },
  {
    en: 'Sirach',
    ar: 'يشوع بن سيراخ',
    aliases:
      /(^|[^\p{L}\p{N}])(?:sirach|ecclesiasticus|ecclus|ben[ -]sira|[ول]?(?:حكمة )?(?:(?:يشوع|يسوع) )?(?:ا?بن )?سيراخ|(?:sir|سي)(?=\.?\s*\d))(?!\p{L})/gu,
    lastChapter: 51,
    path: '26-Sefr-Yashoue-Ebn-Sirakh/Tafseer-Sefr-Yasho3-Ibn-Sira5',
  },
  {
    en: '3 Maccabees',
    ar: 'المكابيين الثالث',
    aliases:
      /(^|[^\p{L}\p{N}])(?:(?:3(?:rd)?|third|iii)\s*(?:book of )?(?:maccabees|macc?|ma)|3\s*(?:(?:ال)?مكابيي?ن|مك)|(?:ال)?مكابي[يو]?ن الثالث)(?!\p{L})/gu,
    lastChapter: 7,
    // This page opens with Malaty's introduction. The seven chapters are Scripture.
    introduction: 'https://coptic-treasures.com/chapter/3maccabees-001-tadros-malaty/',
  },
] as const

const patristic =
  /\b(?:ecfs?|fathers|(?:church|early|holy|apostolic|desert) father|patristic\w*|catena(?:bible)?|new advent|augustine|ambrose|athanasius|cyril|chrysostom|origen|clement|tertullian|jerome|gregory|basil)\b|الاباء|اباء الكنيسة|ابائي|اغسطينوس|ذهبي الفم/u
const commentary =
  /\b(?:commentar(?:y|ies)|commentators?|exegesis|interpret\w*|explain|explanation|meaning|mean|introduction|overview|study|reflection|meditation)\b|تفسير|تفاسير|شرح|فسر|معن[ىي]|مقدمة|تامل/u
const quotation = /\b(?:quote|recite|verbatim|read aloud|text only)\b|اقتبس|تلاوة|النص فقط/u
const afterBook = /^\s*[.,،:]?\s*(?:(?:ch(?:apters?)?\.?|(?:ال)?اصحاح)\s*)?(-?\d+)/u
const beforeBook = /(?:\bchapter|(?:ال)?اصحاح)\s*(\d+) (?:of (?:the book of )?|من (?:سفر )?)$/u
const verseTail = /^(?:\s*[:.]\s*\d+(?:\s*[-–]\s*\d+)?)?[?؟!.,]*$/u
const nextChapter = /^\s*(?:[,،;؛&](?:\s*and)?|and|و)\s*(\d+)(?=\s*(?:$|[?؟!.,،;؛&:–-]|and\b|و))/u

type Reading = { title: string; authors: string; href: string }
type Reference = { book: (typeof editions)[number]; chapter?: number; index: number }

// Both the reading links and the local PDF index use the same book and chapter
// recognition. Neither one resolves a verse to a specific commentary passage.
export function commentaryReferences(question: string) {
  const q = question
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}ـ]/gu, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/\s+/g, ' ')
    .trim()
  if (patristic.test(q)) return
  if (quotation.test(q) && !/\b(?:explain|interpret|meaning)\b|اشرح|فسر|المعنى/u.test(q)) return
  const writers = namedWriters(q)
  if (writers.length && !writers.some((w) => w.label === 'Malaty')) return
  const asked = writers.length > 0 || commentary.test(q)
  const references = findReferences(q, asked)
  // A bare list is a lookup only if every item is a scripture reference.
  if (!asked && !references.length) {
    const parts = q.split(/\s*[,،;؛&]\s*|\s+(?:and\s+|و\s*)/u)
    if (parts.length < 2) return
    for (const part of parts) {
      const group = findReferences(part, false)
      if (!group.length) return
      references.push(...group)
    }
  }
  if (references.length) return { arabic: /[ء-ي]/u.test(q), references }
}

function findReferences(q: string, asked: boolean) {
  const references: Reference[] = []
  for (const book of editions) {
    for (const match of q.matchAll(book.aliases)) {
      // Keep the leading delimiter. Older iOS web views do not support lookbehind.
      const before = q.slice(0, match.index + match[1].length)
      const after = q.slice(match.index + match[0].length)
      if (/(?:^| )\d+ $/.test(before)) continue
      const address = afterBook.exec(after)
      const reversed = beforeBook.exec(before)
      const raw = address?.[1] ?? reversed?.[1]
      let tail = after.slice(address?.[0].length ?? 0)
      if (address && /^(?:\p{L}|\s*[:.]\s*0+(?!\d))/u.test(tail)) continue
      if (!raw) {
        if (asked) references.push({ book, index: match.index })
        continue
      }
      if (!asked && !/^(?:book of |سفر )?$/.test(before.slice(0, reversed?.index))) continue

      // Only expand ranges directly after chapter numbers. Once we meet a
      // verse separator, the numbers that follow belong to that verse list.
      let first = Number(raw)
      const chapters: number[] = []
      while (true) {
        const end = /^\s*[-–]\s*(\d+)/.exec(tail)
        const last = end ? Number(end[1]) : first
        if (first < 1 || last < first || last > book.lastChapter) break
        for (let n = first; n <= last; n++) chapters.push(n)
        if (end) tail = tail.slice(end[0].length)
        const next = nextChapter.exec(tail)
        if (!next) break
        first = Number(next[1])
        tail = tail.slice(next[0].length)
      }
      if (!asked && !verseTail.test(tail)) continue
      for (const chapter of chapters) references.push({ book, chapter, index: match.index })
    }
  }
  return references.sort((a, b) => a.index - b.index)
}

export function commentaryEditions(question: string) {
  const matched = commentaryReferences(question)
  if (!matched) return
  const { arabic, references } = matched
  const malaty = arabic ? 'القمص تادرس يعقوب ملطي' : 'Fr. Tadros Yacoub Malaty'
  const coauthor = arabic ? ' والشماس بيشوي بشرى فايز' : ' and Deacon Bishoy Boshra Fayez'
  const links = new Map<string, Reading>()
  for (const { book, chapter } of references) {
    if ('introduction' in book) {
      links.set(book.introduction, {
        title: arabic ? 'مقدمة سفر ' + book.ar : 'Introduction to ' + book.en,
        authors: malaty,
        href: book.introduction,
      })
    } else {
      const suffix = chapter ? '01-Chapter-' + String(chapter).padStart(2, '0') : '00-index'
      const href = stTakla + book.path + '__' + suffix + '.html'
      const label = arabic ? 'تفسير سفر ' + book.ar : 'Commentary on ' + book.en
      const number = chapter?.toLocaleString(arabic ? 'ar-EG' : 'en')
      links.set(href, {
        title: chapter ? label + (arabic ? ' · الأصحاح ' : ' ') + number : label,
        authors: malaty + coauthor,
        href,
      })
    }
  }
  return {
    lang: arabic ? 'ar' : 'en',
    heading: arabic ? 'قراءات إضافية بالعربية' : 'Further reading in Arabic',
    links: [...links.values()],
  }
}
