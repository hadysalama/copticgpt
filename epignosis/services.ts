import { z } from 'zod'
import { parseVerse } from './verses.ts'
import type { Passage } from './pinecone.ts'

type Service =
  | { name: 'get_verse'; ref: string; old: boolean }
  | { name: 'lookup_lexicon'; word: string }
  | { name: 'readings'; date: string }

export function requestedService(question: string, today = new Date()): Service | undefined {
  const verse = parseVerse(question)
  const strong = /\bG(\d{1,4})\b/i.exec(question)
  const greek = question.match(/\p{Script=Greek}[\p{Script=Greek}\p{M}]{1,36}/u)
  const transliteration = question.match(
    /(?:Greek (?:word|term)|meaning of|define)\s+[“"‘']?([A-Za-z]{2,30})/i,
  )
  if (strong) return { name: 'lookup_lexicon', word: 'G' + strong[1] }
  if (greek && /\b(define|word|meaning|means?|lexicon|strong.s|greek|translate)\b|معنى/i.test(question))
    return { name: 'lookup_lexicon', word: greek[0] }
  if (
    verse &&
    /\b(greek|original text|septuagint|byzantine|kjv|parallel translations?|royal archives)\b|اليونان/i.test(
      question,
    )
  ) {
    const old =
      !/^(?:Matt|Mark|Luke|John|Acts|Rom|[12]Cor|Gal|Eph|Phil|Col|[12]Thess|[12]Tim|Titus|Phlm|Heb|Jas|[12]Pet|[123]John|Jude|Rev)\./.test(
        verse.key,
      )
    return { name: 'get_verse', ref: verse.label, old }
  }
  if (transliteration && /\bgreek\b/i.test(question))
    return { name: 'lookup_lexicon', word: transliteration[1] }
  if (!/\b(katameros|lectionary|readings?|gospel|epistle)\b|قطمارس|قراءات/i.test(question)) return
  const dates = question.match(
    /\b\d{4}-\d\d-\d\d\b|\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) \d{1,2},? \d{4}\b/i,
  )
  if (!dates && !/\b(today|tomorrow|yesterday)\b|اليوم/i.test(question)) return
  const date = dates ? new Date(dates[0] + ' 00:00 UTC') : new Date(today)
  if (!Number.isFinite(date.getTime())) return
  if (!dates)
    date.setUTCDate(
      date.getUTCDate() + (/tomorrow/i.test(question) ? 1 : /yesterday/i.test(question) ? -1 : 0),
    )
  const iso = date.toISOString().slice(0, 10)
  if (dates && /^\d/.test(dates[0]) && dates[0] !== iso) return
  return { name: 'readings', date: iso }
}

const royalURL = z
  .url()
  .refine(
    (raw) =>
      new URL(raw).origin === 'https://royalarchives.org' && !new URL(raw).username && !new URL(raw).password,
  )
const verseResult = z.object({
  book: z.string(),
  chapter: z.number(),
  verse: z.number(),
  citation: z.string(),
  url: royalURL,
  texts: z.record(z.string(), z.object({ label: z.string(), text: z.string() })),
})
const definition = z.object({
  strongs: z.string(),
  lemma: z.string(),
  transliteration: z.string(),
  gloss: z.string(),
  entries: z.array(z.object({ definition: z.string() })),
  occurrences_url: royalURL,
})
const lectionary = z.object({
  sections: z.array(
    z.object({
      title: z.string(),
      subSections: z.array(
        z.object({
          readings: z.array(
            z.object({
              passages: z.array(z.object({ bookTranslation: z.string(), ref: z.string() })).nullish(),
            }),
          ),
        }),
      ),
    }),
  ),
})

export async function readService(tool: Service, signal: AbortSignal): Promise<Passage[]> {
  const init = { signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]), redirect: 'error' as const }
  if (tool.name === 'readings') {
    const url =
      'https://api.katameros.app/readings/gregorian/' +
      tool.date.split('-').reverse().join('-') +
      '?languageId=2'
    const r = await fetch(url, init)
    if (!r.ok) throw new Error('No readings')
    const parsed = lectionary.parse(await r.json())
    return parsed.sections
      .flatMap((s) => {
        const refs = s.subSections.flatMap((sub) =>
          sub.readings.flatMap((row) => (row.passages ?? []).map((p) => p.bookTranslation + ' ' + p.ref)),
        )
        if (!refs.length) return []
        const source = 'Katameros · ' + tool.date + ' · ' + s.title
        return [{ source, text: source + ' · ' + refs.join(', '), url }]
      })
      .slice(0, 5)
  }
  const args =
    tool.name === 'get_verse'
      ? { ref: tool.ref, versions: [tool.old ? 'grclxx' : 'grcbyz', 'kjv'] }
      : /^G\d+$/.test(tool.word)
        ? { strongs: tool.word }
        : { word: tool.word }
  const response = await fetch('https://mcp.royalarchives.org/mcp', {
    ...init,
    method: 'POST',
    headers: { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: tool.name, arguments: args },
    }),
  })
  if (!response.ok) throw new Error('No archive result')
  const { result } = await response.json()
  if (result?.isError) return []
  if (tool.name === 'lookup_lexicon') {
    const v = definition.parse(result?.structuredContent)
    if (/^G\d+$/.test(tool.word) && v.strongs !== tool.word) return []
    return [
      {
        source: 'Strong’s Greek · ' + v.strongs + ' · ' + v.lemma,
        text: [v.lemma, v.transliteration, v.gloss, v.entries[0]?.definition].join(' · ').slice(0, 1200),
        url: v.occurrences_url,
      },
    ]
  }
  const v = verseResult.parse(result?.structuredContent)
  if (parseVerse(v.citation)?.key !== parseVerse(tool.ref)?.key) return []
  return Object.values(v.texts)
    .slice(0, 2)
    .map((t) => ({ source: v.citation + ' · ' + t.label, text: t.text.slice(0, 1800), url: v.url }))
}
