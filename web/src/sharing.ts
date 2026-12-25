import { guides, sourceLink, type Turn } from './library.ts'
import { gzipReader } from './gzip.ts'

// A link contains one selected answer. The fragment is decoded by the reader's
// browser. No storage endpoint, identity, history, diagnostics or model state.
function citations(turn: Turn) {
  return turn.sources.map(
    (source, index) =>
      sourceLink(turn, index)?.href ??
      (turn.kind === 'Guide' ? guides.find((g) => g.source === source)?.href : undefined) ??
      null,
  )
}
export function plainAnswer(turn: Turn) {
  const links = citations(turn)
  const sources = turn.sources.map(
    (source, i) => '[' + (i + 1) + '] ' + source + (links[i] ? '\n' + links[i] : ''),
  )
  return [turn.question, turn.answer, ...sources].join('\n\n')
}
const limit = 48000
export async function shareFragment(turn: Turn) {
  const data = JSON.stringify([turn.question, turn.answer, turn.kind, turn.sources, citations(turn)])
  let bytes: Uint8Array = new TextEncoder().encode(data)
  if (bytes.length > limit) throw new Error('Too large')
  const gzip = typeof CompressionStream !== 'undefined'
  if (gzip)
    bytes = new Uint8Array(
      await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(),
    )
  const payload = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
  return '#share/1' + (gzip ? 'z' : 'u') + payload
}
export async function readShared(fragment: string): Promise<Turn> {
  if (fragment.length > limit * 1.5) throw Error('Too large')
  const match = /^#share\/1([uz])([\w-]+)$/.exec(fragment)
  if (!match) throw Error('Invalid link')
  const bytes = Uint8Array.from(atob(match[2].replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )
  const blob = new Blob([bytes])
  const reader = match[1] === 'z' ? await gzipReader(blob, limit) : blob.stream().getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let data = '',
    size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) throw Error('Too large')
      data += decoder.decode(value, { stream: true })
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const [question, answer, kind, sources, links] = JSON.parse(data + decoder.decode())
  if (
    typeof question !== 'string' ||
    question.length > 1200 ||
    typeof answer !== 'string' ||
    !answer.trim() ||
    !['AI', 'Guide', 'Search', 'Help', 'Offline'].includes(kind) ||
    !Array.isArray(sources) ||
    sources.length > 20 ||
    !sources.every((s) => typeof s === 'string' && s.length <= 500) ||
    !Array.isArray(links) ||
    links.length !== sources.length
  )
    throw Error('Invalid content')
  const turn: Turn = { question, answer, kind, sources, links }
  turn.links = sources.map((_, i) => sourceLink(turn, i)?.href ?? null)
  return turn
}
