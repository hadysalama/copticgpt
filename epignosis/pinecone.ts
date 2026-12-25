import { Pinecone } from '@pinecone-database/pinecone'
import { normalize, tokens } from './terms.ts'
import { references, passagesFromPages } from './verses.ts'
import { dayReadings } from './synaxarium.ts'
import { matchesCommentary, comparisonPassages, type comparisonQueries } from './compare.ts'
import { modernNotes } from '../web/src/commentary.ts'
import { bookCitation } from '../web/src/earlyLocations.ts'
import titles from './commentaries.json' with { type: 'json' }

export type Passage = { source: string; text: string; url?: string }
export type Chunk = Passage & { id: string }
type Hit = {
  title?: unknown
  locations?: unknown
  body?: unknown
  topics?: unknown
  _clauses?: Array<{ rank: number; score: number | null } | null>
}

// Pinecone returns groups of adjacent passages. Pick the individual passage
// that supports the match, keeping its own page number for the citation.
export function selectPassages(question: string, matches: Hit[]): Passage[] {
  const query = [...new Set(tokens(question))].slice(0, 24)
  const phrase = normalize(question)
    .trim()
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .trim()
  const candidates = matches.flatMap((hit, rank) => {
    if (
      typeof hit.body !== 'string' ||
      typeof hit.title !== 'string' ||
      typeof hit.locations !== 'string' ||
      typeof hit.topics !== 'string'
    )
      return []
    let locations: unknown
    try {
      locations = JSON.parse(hit.locations)
    } catch {
      return []
    }
    const parts = hit.body.split('\n')
    if (
      !Array.isArray(locations) ||
      locations.length !== parts.length ||
      !locations.every((l) => typeof l === 'string')
    )
      return []
    const title = hit.title
    const excerpt = hit.topics.split(' — ')[1]
    const semantic = hit._clauses?.[1]
    const titleTokens = new Set(tokens(hit.title))
    const topicTokens = new Set(tokens(hit.topics))
    const titleMatch = query.filter((q) => titleTokens.has(q)).length
    const options = parts
      .map((text, i) => {
        const words = tokens(text)
        const unique = new Set(words)
        const overlap = query.filter((q) => unique.has(q)).length
        const repeats = words.filter((t) => query.includes(t)).length - overlap
        const exact = phrase.length > 3 && normalize(text).includes(phrase)
        const representative = excerpt && text.includes(excerpt)
        const context = [...unique].filter((t) => topicTokens.has(t)).length
        const score =
          (overlap + 0.45 * titleMatch) / Math.max(1, query.length) +
          (exact ? 0.65 : 0) +
          Math.min(0.12, repeats * 0.025) +
          0.17 / (1 + rank / 3) +
          (representative ? 0.06 : 0) +
          Math.min(context, 10) * 0.004
        return { ...bookCitation(title, locations[i]), text, score, overlap }
      })
      .filter((item) => item.text.trim())
    const best = options.sort((a, b) => b.score - a.score)[0]
    if (!best) return []
    // Semantic matches can have zero words in common across languages.
    if (!best.overlap && !titleMatch && (!semantic || semantic.rank > 4)) return []
    return [{ ...best, semantic: semantic?.rank ?? Infinity }]
  })
  const order = candidates.sort((a, b) => b.score - a.score)
  const topSemantic = candidates.find((c) => c.semantic === 1)
  if (topSemantic) order.splice(2, 0, topSemantic)
  const result: Passage[] = []
  for (const { source, text, url } of order) {
    if (result.some((p) => p.source === source || p.text === text)) continue
    result.push(url ? { source, text, url } : { source, text })
    if (result.length === 5) break
  }
  return result
}

export function library(env: NodeJS.ProcessEnv) {
  const { PINECONE_INDEX: name, PINECONE_NAMESPACE: namespace, PINECONE_API_KEY: apiKey } = env
  if (!name && !namespace) return
  if (!apiKey || !name || !namespace || namespace === '__default__')
    throw new Error('Configure a Pinecone index, key and dedicated namespace.')
  const pc = new Pinecone({ apiKey, maxRetries: 2 })
  const index = pc.index({ name, namespace })
  return {
    async fathers(key: string, question: string): Promise<Passage[]> {
      const rows = references(key)
      if (!rows.length) return []
      const { documents } = await index.documents.fetch({
        ids: [...new Set(rows.map(([id]) => id))],
      })
      return passagesFromPages(rows, documents, question)
    },
    async calendar(day: Parameters<typeof dayReadings>[0]) {
      const { documents } = await index.documents.fetch({
        ids: [...new Set(day.entries.map((row) => row[0]))],
      })
      return dayReadings(day, documents)
        .slice(0, 5)
        .map((hit) => ({ ...hit, source: hit.source + ' · ' + day.label }))
    },
    async comparison(requests: ReturnType<typeof comparisonQueries>) {
      const hits = await Promise.all(
        requests.map(async (request) => {
          // Prefer the checked page summary over a fuzzy match elsewhere in the volume.
          // This is a paraphrase, never a quotation from the primary text.
          const note = modernNotes.find((n) => n.key === request.verse && n.label === request.label)
          if (note)
            return [
              {
                source: note.source,
                url: note.url,
                text: 'Reviewed summary of the page. Do not quote as source text. ' + note.en,
              },
            ]
          const choices = titles.filter((title) => matchesCommentary(request, title))
          if (!choices.length) return []
          return retrieve(request.query, choices).catch(() => [])
        }),
      )
      return comparisonPassages(requests, hits)
    },
    search: (question: string) => retrieve(question),
  }
  async function retrieve(question: string, choices?: string[]): Promise<Passage[]> {
    const query = question.trim()
    if (!query || !/[\p{L}\p{N}]/u.test(query)) return []
    const keywords = [...new Set(tokens(query))].slice(0, 24).join(' ') || query
    const lexical = { type: 'text', fields: ['body', 'topics'], query: keywords }
    const options = {
      topK: 10,
      filter: choices ? { title: { $in: choices } } : undefined,
      includeFields: ['title', 'locations', 'body', 'topics'],
    }
    try {
      const result = await index.documents.search({
        ...options,
        scoreBy: [lexical, { type: 'embed', field: 'topics', query }],
        fusion: { type: 'rrf', rankConstant: 20, window: 50, includeScores: true },
      })
      return selectPassages(query, result.matches)
    } catch (e) {
      // If inference is throttled, the same index can still search the text.
      if ((e as { status?: number }).status !== 429) throw e
      const result = await index.documents.search({ ...options, scoreBy: [lexical] })
      return selectPassages(query, result.matches)
    }
  }
}
