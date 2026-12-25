// Pure local file format and search functions. The browser uses a compact copy
// of the desktop vectors. Neither Pinecone nor a Chroma server is needed.
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'

export type LibraryInfo = {
  id: string
  records: number
  titles: number
  passages: number
  semantic: boolean
  bytes: number
}
export type LibraryRow = { title: string; body: string; topics: string; locations: string[] }
export type Match = { source: string; passage: string; url?: string; verse?: string }
type Counts = Pick<LibraryInfo, 'records' | 'titles' | 'passages'>
export class PackError extends Error {}
export const problem = 'Choose an intact Epignosis library (.e5pack or .jsonl.gz).'
const maxRecords = 200000
const headerSize = 1024
const dimensions = 384
export const chunkRecords = 32
export const segmentRecords = 4096
const shards = 128
const headerDecoder = new TextDecoder('utf-8', { fatal: true })
const check = (ok: unknown) => {
  if (!ok) throw new PackError(problem)
}
const count = (x: unknown, max: number) => typeof x === 'number' && Number.isInteger(x) && x > 0 && x <= max

export async function openArchive(file: Blob, signal: AbortSignal, onProgress: (p: number) => void) {
  check(file.size >= 16 && file.size <= 1024 * 1024 * 1024)
  const header = new Uint8Array(await file.slice(0, headerSize).arrayBuffer())
  if (header[0] === 31 && header[1] === 139) return { gzip: file }
  const h = JSON.parse(headerDecoder.decode(header))
  check(
    h?.format === 'epignosis-e5-v1' &&
      h.model === 'multilingual-e5-small' &&
      h.dimensions === dimensions &&
      count(h.records, maxRecords) &&
      /^[0-9a-f]{64}$/.test(h.sha256),
  )
  const end = headerSize + dimensions * h.records
  check(end + 16 <= file.size)
  const hash = sha256.create()
  const step = 2 ** 21
  for (let pos = headerSize; pos < file.size; pos += step) {
    signal.throwIfAborted()
    hash.update(new Uint8Array(await file.slice(pos, pos + step).arrayBuffer()))
    onProgress(Math.min(1, (pos + step) / file.size))
  }
  check(bytesToHex(hash.digest()) === h.sha256)
  signal.throwIfAborted()
  return { gzip: file.slice(end), vectors: file.slice(headerSize, end), records: h.records as number }
}

// Backpressure limits memory on phones. Only the decompressor's current chunk
// and one line of UTF-8 text are retained, even for a full library.
export async function* linesInArchive(gzip: Blob, signal: AbortSignal) {
  if (typeof DecompressionStream !== 'function')
    throw new PackError('Update this browser to import a compressed library.')
  const reader = gzip.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const decode = new TextDecoder('utf-8', { fatal: true })
  let carry = '',
    total = 0
  try {
    while (true) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      check(total <= 1.5 * 1024 ** 3)
      const lines = (carry + decode.decode(value, { stream: true })).split('\n')
      carry = lines.pop()!
      check(carry.length <= 65536)
      for (const line of lines) {
        check(line.length <= 65536 && line.length > 0)
        yield line
      }
    }
    carry += decode.decode()
    if (carry) yield carry
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export function readCounts(line: string): Counts {
  const x = JSON.parse(line)
  check(
    x?.format === 'epignosis-library-v1' &&
      count(x.records, maxRecords) &&
      count(x.titles, x.records) &&
      count(x.passages, x.records * 5) &&
      x.passages >= x.records,
  )
  return { records: x.records, titles: x.titles, passages: x.passages }
}
export function readRow(line: string): LibraryRow {
  check(line.length <= 65536)
  const x = JSON.parse(line)
  check(x && ['title', 'body', 'topics'].every((key) => typeof x[key] === 'string' && x[key].trim()))
  check(
    x.title.length <= 512 && x.topics.length <= 1024 && x.body.length <= 12000 && !/[\r\n\0]/.test(x.title),
  )
  check(
    Array.isArray(x.locations) &&
      count(x.locations.length, 5) &&
      x.locations.every((l: unknown) => typeof l === 'string' && /^(?:p\. |section )\d{1,12}$/.test(l)),
  )
  const chunks = x.body.split('\n')
  check(chunks.length === x.locations.length && chunks.every((part: string) => part.trim()))
  return { title: x.title, body: x.body, topics: x.topics, locations: x.locations }
}

const common = new Set(
  'a an and as at by can do for from how i in is me of on or the to was what when where why with ابحث الكتاب في من عن على الى هل ما او ان'.split(
    ' ',
  ),
)

function fold(text: string) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}ـ]+/gu, '')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩۰-۹]/g, (n) => String(n.charCodeAt(0) & 15))
}
const split = (text: string) => fold(text).match(/[\p{L}\p{N}]+/gu) ?? []
function containsPhrase(tokens: string[], terms: string[]) {
  const phrase = ' ' + terms.join(' ') + ' '
  return (
    (' ' + tokens.join(' ') + ' ').includes(phrase) ||
    (terms.length > 1 && (' ' + tokens.filter((t) => !common.has(t)).join(' ') + ' ').includes(phrase))
  )
}
export function preferPhrase(matches: Match[], terms: string[]) {
  if (terms.length < 2) return matches
  const direct: Match[] = [],
    other: Match[] = []
  for (const item of matches) {
    const output = containsPhrase(split(item.passage), terms) ? direct : other
    output.push(item)
  }
  return [...direct, ...other]
}
export function queryWords(query: string) {
  const values = [...new Set(split(query.trim()))]
  const meaningful = values.filter((w) => !common.has(w))
  return (meaningful.length ? meaningful : values).slice(0, 12)
}
function hashWord(word: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 0x01000193)
  return (h ^ (h >>> 16)) >>> 0
}

// Each posting stores a term fingerprint, a small frequency, and a group
// within this segment. A query touches only the shards for its own terms.
// Verify actual words in the final passage before returning a keyword hit.
export class LocalIndex {
  bins: number[][] = Array.from({ length: shards }, () => [])
  add(index: number, row: LibraryRow) {
    const frequencies = new Map<number, number>()
    function include(text: string, weight: number) {
      for (const w of split(text)) {
        const key = hashWord(w)
        frequencies.set(key, Math.min(15, (frequencies.get(key) ?? 0) + weight))
      }
    }
    include(row.body, 1)
    include(row.title, 4)
    include(row.topics, 2)
    for (const [key, n] of frequencies)
      this.bins[key & (shards - 1)].push((key & 0xffff0000) | (n << 12) | (index & (segmentRecords - 1)))
  }
}
export const wordShard = (word: string) => hashWord(word) & (shards - 1)
export const partKey = (segment: number, shard: number) => segment * shards + shard

export function keywordScores(records: number, words: string[], parts: Map<number, Uint32Array>) {
  const scores = new Float32Array(records)
  const count = new Uint8Array(records)
  const segments = Math.ceil(records / segmentRecords)
  for (const term of words) {
    const h = hashWord(term) & 0xffff0000
    const matches: number[] = []
    const weights: number[] = []
    for (let segment = 0; segment < segments; segment++) {
      const row = parts.get(partKey(segment, wordShard(term)))
      if (!row) continue
      for (const p of row) {
        if ((p & 0xffff0000) !== h) continue
        matches.push(segment * segmentRecords + (p & 4095))
        weights.push((p >>> 12) & 15)
      }
    }
    const relevance = 1 + Math.log((records + 1) / (matches.length + 1))
    for (const [i, id] of matches.entries()) {
      scores[id] += relevance * (weights[i] / (weights[i] + 2))
      count[id]++
    }
  }
  return scores.map((s, i) => s * (1 + count[i]) * (count[i] === words.length ? 1.25 : 1))
}

export function vectorScores(query: Float32Array, vectors: Int8Array) {
  check(query.length === dimensions && query.every(Number.isFinite) && vectors.byteLength % dimensions === 0)
  const scores = new Float32Array(vectors.length / dimensions)
  let norm = 0
  for (const x of query) norm += x * x
  check(norm > 0)
  for (let i = 0, offset = 0; i < scores.length; i++) {
    let dot = 0,
      magnitude = 0
    for (let j = 0; j < dimensions; j++) {
      const n = vectors[offset++]
      dot += n * query[j]
      magnitude += n * n
    }
    scores[i] = magnitude > 0 ? dot / Math.sqrt(norm * magnitude) : 0
  }
  return scores
}
export function rankRecords(lexical: Float32Array, cosine?: Float32Array) {
  const fused = new Map<number, number>()
  function append(scores: Float32Array, weight: number) {
    const top: number[] = []
    for (const [i, value] of scores.entries()) {
      if (value <= 0 || (top.length >= 40 && value <= scores[top[top.length - 1]])) continue
      let j = top.length
      while (j > 0 && scores[top[j - 1]] < value) j--
      top.splice(j, 0, i)
      if (top.length > 40) top.pop()
    }
    for (const [rank, i] of top.entries()) fused.set(i, (fused.get(i) ?? 0) + weight / (12 + rank))
  }
  append(lexical, 1)
  if (cosine) append(cosine, 1)
  return [...fused].sort((a, b) => b[1] - a[1]).map(([index]) => index)
}
export function bestPassage(row: LibraryRow, terms: string[], semantic: boolean): Match | undefined {
  const title = new Set(split(row.title))
  let best = -1,
    result: Match | undefined
  for (const [i, text] of row.body.split('\n').entries()) {
    const tokens = split(text)
    const bag = new Set(tokens)
    let hits = 0
    for (const term of terms) hits += bag.has(term) ? 2 : title.has(term) ? 1 : 0
    if (!hits && !semantic) continue
    const inTopic = row.topics.includes(text.slice(0, Math.min(60, text.length)))
    const value = hits + (containsPhrase(tokens, terms) ? 3 : 0) + (inTopic ? 0.5 : 0)
    if (value <= best) continue
    best = value
    result = { source: row.title + ' · ' + row.locations[i], passage: text }
  }
  return result
}
