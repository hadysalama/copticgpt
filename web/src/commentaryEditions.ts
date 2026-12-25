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
  /\b(?:commentar(?:y|ies)|commentators?|exegesis|interpret\w*|explain|explanation|meaning|mean|introduction|overview|study)\b|تفسير|تفاسير|شرح|فسر|معن[ىي]|مقدمة/u
const afterBook = /^\s*[.,،:]?\s*(?:(?:ch(?:apter)?\.?|(?:ال)?اصحاح)\s*)?(-?\d+)/u
const beforeBook = /(?:\bchapter|(?:ال)?اصحاح)\s*(\d+) (?:of (?:the book of )?|من (?:سفر )?)$/u
const verseTail = /^(?:\s*[:.]\s*\d+(?:\s*[-–]\s*\d+)?)?[?؟!.,]*$/u

type Reading = { title: string; authors: string; href: string }

// Only links, built on the device. Never treat a whole chapter as a verse citation.
export function commentaryEditions(question: string) {
  const q = question
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}ـ]/gu, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/\s+/g, ' ')
    .trim()
  if (patristic.test(q)) return
  const writers = namedWriters(q)
  if (writers.length && !writers.some((w) => w.label === 'Malaty')) return
  const asked = writers.length > 0 || commentary.test(q)
  const arabic = /[ء-ي]/u.test(q)
  const malaty = arabic ? 'القمص تادرس يعقوب ملطي' : 'Fr. Tadros Yacoub Malaty'
  const coauthor = arabic ? ' والشماس بيشوي بشرى فايز' : ' and Deacon Bishoy Boshra Fayez'
  const links = new Map<string, Reading>()
  for (const book of editions) {
    for (const match of q.matchAll(book.aliases)) {
      // Keep the leading delimiter. Older iOS web views do not support lookbehind.
      const before = q.slice(0, match.index + match[1].length)
      const after = q.slice(match.index + match[0].length)
      if (/(?:^| )\d+ $/.test(before)) continue
      const address = afterBook.exec(after)
      const reversed = beforeBook.exec(before)
      const raw = address?.[1] ?? reversed?.[1]
      const tail = after.slice(address?.[0].length ?? 0)
      if (address && /^(?:\p{L}|\s*[:.]\s*0+(?!\d))/u.test(tail)) continue
      // Accept bare references as well as requests to explain a book or passage.
      const bare =
        raw && /^(?:book of |سفر )?$/.test(before.slice(0, reversed?.index)) && verseTail.test(tail)
      if (!asked && !bare) continue
      const chapter = raw ? Number(raw) : undefined
      if (chapter !== undefined && (chapter < 1 || chapter > book.lastChapter)) continue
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
  }
  if (!links.size) return
  return {
    lang: arabic ? 'ar' : 'en',
    heading: arabic ? 'قراءات إضافية بالعربية' : 'Further reading in Arabic',
    links: [...links.values()],
  }
}
