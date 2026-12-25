import { earlyBooks } from './earlyWorks.ts'

export type EarlyHit = {
  id: string
  index: number
  label: string
  source: string
  url: string
  snippet: string
}

function fold(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function excerpt(text: string, first: string) {
  const flat = text.replace(/\s+/gu, ' ').trim()
  if (flat.length <= 230) return flat
  const matches = flat.matchAll(/[\p{L}\p{M}\p{N}]+/gu)
  let at = 0
  for (const token of matches) {
    if (fold(token[0]) === first) {
      at = token.index
      break
    }
  }
  const start = at > 85 ? flat.lastIndexOf(' ', at - 60) + 1 : 0
  const end = flat.indexOf(' ', start + 190)
  return (start ? '…' : '') + flat.slice(start, end > 0 ? end : undefined) + (end > 0 ? '…' : '')
}

// One volume at a time on a disposable worker. No personal query, page or
// index is persisted. Rank phrases ahead of sections with scattered terms.
export async function scanEarlyTexts(query: string, signal?: AbortSignal): Promise<EarlyHit[]> {
  const phrase = fold(query)
  if (!phrase || query.length > 160) return []
  const words = [...new Set(phrase.split(' '))]
  const rows: { score: number; hit: EarlyHit }[] = []
  for await (const { work, parts } of earlyBooks(signal)) {
    signal?.throwIfAborted()
    for (const [index, { text, label, url }] of parts.entries()) {
      const value = ' ' + fold(text) + ' '
      const at = value.indexOf(' ' + phrase + ' ')
      if (at === -1 && !words.every((word) => value.includes(' ' + word + ' '))) continue
      const pos = at === -1 ? value.indexOf(' ' + words[0] + ' ') : at
      const score = (at >= 0 ? 2 : 0) + 1 / (1 + pos / 250) + 200 / (400 + value.length)
      if (rows.length === 40 && score <= rows[39].score) continue
      rows.push({
        score,
        hit: {
          id: work.id,
          index,
          label,
          source: work.title + ' · ' + label,
          url,
          snippet: excerpt(text, words[0]),
        },
      })
      rows.sort((a, b) => b.score - a.score)
      if (rows.length > 40) rows.pop()
    }
  }
  return rows.map(({ hit }) => hit)
}
