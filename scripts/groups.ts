import { createHash } from 'node:crypto'
import { indexTokensV1 as tokens } from '../epignosis/terms.ts'
import type { Chunk } from '../epignosis/pinecone.ts'

// Keep nearby passages together. Embed one representative excerpt and
// recurring terms per group, retaining the full wording separately for BM25.
function describe(title: string, texts: string[]) {
  const words = tokens(texts.join(' ')).filter((t) => t.length >= 3 && !/^\d+$/u.test(t))
  const frequency = new Map<string, number>()
  for (const word of words) frequency.set(word, (frequency.get(word) ?? 0) + 1)
  const top = [...frequency.keys()].sort((a, b) => frequency.get(b)! - frequency.get(a)!).slice(0, 10)
  let best = '',
    score = -1
  for (const text of texts) {
    for (const sentence of text.split(/[.!?؟。؛]\s+/u)) {
      const sample = sentence.split(/\s+/, 21).join(' ')
      const terms = new Set(tokens(sample))
      const relevance = top.filter((w) => terms.has(w)).length + Math.min(terms.size, 9) / 10
      if (relevance > score) {
        best = sample
        score = relevance
      }
    }
  }
  const included = new Set(tokens(best))
  return [
    title.slice(0, 80),
    best.slice(0, 160),
    top
      .filter((t) => !included.has(t))
      .slice(0, 6)
      .join(' ')
      .slice(0, 75),
  ].join(' — ')
}

export function groupPassages(title: string, records: Chunk[]) {
  const docs = []
  for (let i = 0; i < records.length; i += 5) {
    const part = records.slice(i, i + 5)
    const texts = part.map((r) => r.text)
    const topics = describe(title, texts)
    const body = texts.join('\n')
    const locations = JSON.stringify(part.map((r) => r.source.slice(title.length + 3)))
    const data = { title, body, topics, locations }
    const digest = createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 24)
    docs.push({ _id: part[0].id + '-' + digest, ...data })
  }
  return docs
}
export type StudyDocument = ReturnType<typeof groupPassages>[number]
