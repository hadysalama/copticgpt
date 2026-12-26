import {
  bibleEditions,
  compareBible,
  lookupBible,
  searchBible,
  verseLabel,
  type BibleLanguage,
  type BibleVerse,
} from './offlineBible.ts'
import { normalizeBookNumbers } from './bookNumbers.ts'
import { calendarAnswer } from './offlineCalendarTools.ts'
import { earlySearchTerm, earlySearchTurn } from './earlySearch.ts'
import { broadCommentary, namedWriters } from './commentary.ts'
import { offlineCommentaries, offlineFatherExplanation } from './offlineFathers.ts'
import { confessionSupport, type Turn } from './library.ts'

const arabic = /[\u0621-\u064a]/
// "Coptic Orthodox commentary" describes the tradition, not the language of a verse.
const copticText =
  /[\u03e2-\u03ef\u2c80-\u2cff]|(?:ب|و)القبطي|\bbohairic\b|\bcoptic\b(?=\s*(?:$|[):,.!?])|\s+(?:translation|edition|text|version|language|bible|and|new testament)\b)|\b(?:in|and|with|compare|read|show|parallel)\s+coptic\b(?!\s+(?:orthodox|church|tradition|commentar\w*|calendar|faith))/i
const englishText = /\benglish\b|(?:ب|و)ال[إا]نجليزي/i
const arabicText = /\barabic\b|(?:ب|و)العربي/i
const parallelText = /\b(?:both|parallel|side by side|all three)\b/i
export function bibleLanguage(query: string): BibleLanguage {
  if (copticText.test(query)) return 'cop'
  if (arabicText.test(query)) return 'ar'
  if (englishText.test(query)) return 'en'
  return arabic.test(query) ? 'ar' : 'en'
}
function requestedEditions(question: string, language: BibleLanguage): BibleLanguage[] {
  const requested: BibleLanguage[] = []
  if (englishText.test(question)) requested.push('en')
  if (arabicText.test(question)) requested.push('ar')
  if (copticText.test(question)) requested.push('cop')
  if (requested.length > 1) return requested
  if (/\ball three\b/i.test(question)) return ['en', 'ar', 'cop']
  if (parallelText.test(question)) return ['en', language === 'cop' ? 'cop' : 'ar']
  return [language]
}
const wantsFathers =
  /\b(?:ecfs?|fathers|church father|early father|patristic\w*|commentar(?:y|ies)|catena)\b|ال[اآ]باء|تفسير الآباء/i
const wantsExplanation =
  /\b(?:explain|meaning|mean|interpret\w*|summari[sz]e|apply|compare|teach|why|lesson|reflection|commentar\w*|context)\b|معن[ىي]|اشرح|فسر|تفسير|تأمل|لماذا/i
const keywords =
  /^(?:(?:please\s+)?(?:find|search|look up)\s+(?:the\s+)?(?:bible|scripture|verses?)(?:\s+(?:for|about|containing|on|with))?|(?:bible|scripture)\s+(?:search|verses?\s+(?:about|on|with))|ابحث في (?:الكتاب المقدس|الإنجيل)(?: عن)?|آيات عن)\s*[:：]?\s+(.+)$/iu

function withoutEdition(question: string) {
  return question
    .trim()
    .replace(/[?؟!.,؛]+$/u, '')
    .replace(/\s*\((?:english|arabic|bohairic(?: coptic)?|coptic)\)$/iu, '')
    .replace(/\s+بال(?:عربي|قبطي|[إا]نجليزي)ة?(?:\s+و\s*ب?ال(?:عربي|قبطي|[إا]نجليزي)ة?){0,2}$/u, '')
    .replace(
      /\s+in (?:english|arabic|bohairic(?: coptic)?|coptic|all three(?: editions)?)(?:(?:,\s*(?:and\s+)?| and )(?:english|arabic|coptic|bohairic(?: coptic)?)){0,2}$/iu,
      '',
    )
    .replace(
      /^(?:(?:read|show(?: me)?|open)\s+)?(?:the\s+)?(?:bohairic(?: coptic)?|coptic|english|arabic)\s+(?:translation|version|text|edition)\s+of\s+/iu,
      '',
    )
}

// Try longest book names first. In particular, an invalid numbered letter
// must not become a valid lookup of the corresponding unnumbered Gospel.
export async function findReference(
  question: string,
  language: BibleLanguage,
): Promise<{ ref: string; verses: BibleVerse[] } | undefined> {
  const normalized = normalizeBookNumbers(withoutEdition(question))
  if (!/\d/.test(normalized)) return
  const direct = await lookupBible(normalized, language)
  if (direct.length) return { ref: normalized, verses: direct }
  const match = /(?:^|\D)(\d{1,3}\s*[:：.]\s*\d{1,3}(?:\s*[-–—−]\s*\d{1,3})?)(?!\d)/u.exec(normalized)
  const chapter =
    /^(?:(?:can you |please )?(?:read|show(?: me)?|open|اقرأ|اعرض)|(?:church )?fathers on|explain|compare)\s+(.+?\s\d{1,3})$/iu.exec(
      normalized,
    )
  if (!match && chapter) {
    const verses = await lookupBible(chapter[1], language)
    if (verses.length) return { ref: chapter[1], verses }
  }
  if (!match) return
  const prefix = normalized
    .slice(0, match.index + match[0].length - match[1].length)
    .replace(/^[\s"'“(]+|[\s"'“(]+$/gu, '')
  const parts = prefix.split(/\s+/).slice(-7)
  for (let i = 0; i < parts.length; i++) {
    const ref = parts.slice(i).join(' ') + ' ' + match[1]
    const verses = await lookupBible(ref, language)
    if (
      verses.length &&
      i &&
      /^(?:\d+|[iv]{1,4}|first|second|third|fourth|\d+(?:st|nd|rd|th))$/i.test(parts[i - 1])
    )
      break
    if (verses.length) return { ref, verses }
  }
}
export function scriptureTurn(question: string, verses: BibleVerse[], notice = ''): Turn {
  const languages = [...new Set(verses.map((v) => v.language))]
  return {
    kind: 'Offline',
    question,
    model: 'Bible',
    answer: [...verses.map((v) => verseLabel(v) + '\n' + v.text), notice].filter(Boolean).join('\n\n'),
    sources: languages.map((l) => bibleEditions[l]),
  }
}
export async function fathersTurn(question: string, ref: string): Promise<Turn> {
  const { fathers: all, modern } = await offlineCommentaries(question, ref)
  const rows = all.slice(0, 25 - modern.length)
  const ar = arabic.test(question)
  const summaries = rows.flatMap((r, i) => {
    const description = offlineFatherExplanation(r, ar ? 'ar' : 'en')
    return description ? [description + ' [' + (i + 1) + ']'] : []
  })
  for (const [i, page] of modern.entries()) {
    summaries.push(page[ar ? 'ar' : 'en'] + ' [' + (rows.length + i + 1) + ']')
  }
  const count =
    all.length > rows.length
      ? ar
        ? 'أول ٢٥ إحالة من ' + all.length + '.'
        : 'Showing the first 25 of ' + all.length + ' references. Choose a single verse to narrow the list.'
      : ''
  const note =
    !rows.length && modern.length
      ? ''
      : rows.length
        ? ar
          ? 'تضم هذه القائمة إحالات إلى الآية، وقد لا تكون كل إحالة تفسيرًا مباشرًا لها.'
          : 'These pages refer to the passage. Some entries may be editorial cross-references. The list may be incomplete.'
        : ar
          ? 'لا توجد إحالات لهذه الآية في الفهرس المتاح دون اتصال.'
          : 'There are no entries for this verse in the offline Fathers index. Try the online library for more sources.'
  return {
    kind: 'Offline',
    question,
    model: modern.length ? 'Commentaries' : 'Church Fathers',
    answer: [...summaries, note, count].filter(Boolean).join('\n\n'),
    sources: [...rows, ...modern].map((row) => row.source),
    links: [...rows, ...modern].map((row) => row.url ?? null),
  }
}
export type OfflineReading = { label: string; text: string }
type StudyResult = { turn?: Turn; reading?: OfflineReading }
export async function studyRequest(
  question: string,
  hasModel: boolean,
  signal?: AbortSignal,
): Promise<StudyResult> {
  const support = confessionSupport(question)
  if (support) return { turn: { ...support, kind: 'Offline', model: 'Pastoral guidance' } }
  const local = calendarAnswer(question)
  if (local) return { turn: local }
  const language = bibleLanguage(question)
  const words = keywords.exec(withoutEdition(question))
  const editions = requestedEditions(question, language)
  let match = await findReference(question, language)
  // A verse may only exist in one of the requested editions.
  for (const code of editions) {
    if (!match && code !== language) match = await findReference(question, code)
  }
  if (!match && language === 'cop' && !words) {
    const other = (await findReference(question, 'en')) || (await findReference(question, 'ar'))
    if (other) {
      const result = await compareBible(other.ref, editions, arabic.test(question) ? 'ar' : 'en')
      return { turn: scriptureTurn(question, result.verses, result.notice) }
    }
  }
  if (!match && words) {
    const results = await searchBible(words[1], language, 21)
    const turn = scriptureTurn(question, results.slice(0, 20))
    turn.model = 'Bible search'
    if (!results.length)
      turn.answer =
        language === 'ar'
          ? 'لم أجد آية تطابق كل كلمات البحث. جرّب كلمات أقل.'
          : 'No verses matched all those words. Try fewer words or a passage reference.'
    if (results.length > 20)
      turn.answer = (language === 'ar' ? 'أول ٢٠ نتيجة' : 'First 20 matching verses') + '\n\n' + turn.answer
    return { turn }
  }
  if (!match) {
    const search = earlySearchTerm(question)
    if (search) return { turn: await earlySearchTurn(question, search, signal) }
    // Keep malformed reading commands out of generation. In particular a
    // model must not silently substitute the Gospel for an invalid epistle.
    const command = normalizeBookNumbers(withoutEdition(question))
    if (
      (language === 'cop' ||
        /^(?:(?:please|can you)\s+)?(?:read|show|open|compare|اقرأ|اعرض|قارن)\s/iu.test(command)) &&
      /\p{L}[\s.]*\d{1,3}\s*[:：.]\s*\d{1,3}/u.test(command)
    ) {
      const message = arabic.test(question)
        ? 'لم أجد هذا المرجع. راجع اسم السفر ورقم الأصحاح والآية.'
        : 'I couldn’t find that passage. Check the book name, chapter and verse.'
      return { turn: scriptureTurn(question, [], message) }
    }
    return {}
  }
  const { ref, verses } = match
  if (wantsFathers.test(question) || broadCommentary(question) || namedWriters(question).length) {
    const found = await fathersTurn(question, ref)
    if (found.sources.length) {
      const bible = scriptureTurn(question, verses.slice(0, 5))
      found.answer = bible.answer + '\n\n' + found.answer
      found.sources.push(...bible.sources)
      found.links?.push(null)
      return { turn: found }
    }
    if (!namedWriters(question).length) return { turn: found }
  }
  if (editions.length > 1 || /[-–—−]/.test(ref)) {
    const comparison = await compareBible(ref, editions, arabic.test(question) ? 'ar' : 'en')
    if (editions.length > 1 || comparison.notice)
      return { turn: scriptureTurn(question, comparison.verses, comparison.notice) }
  }
  const turn = scriptureTurn(question, verses)
  if (!wantsExplanation.test(question) || !hasModel) {
    if (!hasModel && wantsExplanation.test(question))
      turn.answer +=
        '\n\n' +
        (language === 'ar' ? 'نزّل نموذجًا محليًا للحصول على شرح.' : 'Install a local model for an explanation.')
    return { turn }
  }
  // Include only complete verses in the small on-device context.
  let text = ''
  const included: BibleVerse[] = []
  for (const item of verses) {
    const next = item.reference + ' ' + item.text
    if (text.length + next.length > 850) break
    text += (text ? '\n' : '') + next
    included.push(item)
  }
  if (!text) return { turn }
  const label =
    included[0].reference +
    (included.length > 1 ? '–' + included.at(-1)!.verse : '') +
    ' · ' +
    bibleEditions[language]
  return { reading: { label, text } }
}
