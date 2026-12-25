import { earlyData } from './earlyData.ts'
import { earlyPageLink } from './earlyLocations.ts'
import { bundledRuntime } from './modelAssets.ts'
import { gunzipSync } from 'fflate'

export type EarlyWork = {
  id: string
  title: string
  author: string
  work: string
  edition: string
  url: string
  sections: number
  note?: string
}

export const earlyWorks: readonly EarlyWork[] = earlyData.map(([id, title, url, sections, note]) => {
  const [author, work, edition] = title.split(' · ')
  return { id, title, author, work, edition, url, sections, note }
})

// Keep the book text out of the JS bundle and open one small volume at a time.
// The PWA caches the compressed volumes. Mobile packages contain regular JSON.
function numberFor(id: string) {
  return parseInt(id[0], 16) % 8
}

async function volumeData(volume: number, signal?: AbortSignal) {
  const path = '/bible/early-' + volume + (bundledRuntime ? '.json' : '.json.gz')
  const response = await fetch(path, { mode: 'same-origin', redirect: 'error', signal })
  if (!response.ok) throw Error('Could not open the volume.')
  const bytes = new Uint8Array(await response.arrayBuffer())
  const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) as Record<string, unknown>
}

function sections(work: EarlyWork, parts: unknown): { label: string; text: string; url: string }[] {
  if (!Array.isArray(parts) || parts.length !== work.sections) throw Error('This volume is incomplete.')
  return parts.map((part, index) => {
    if (!Array.isArray(part) || part.length !== 2 || part.some((s) => typeof s !== 'string' || !s.trim()))
      throw Error('This reading is incomplete.')
    return { label: part[0], text: part[1], url: earlyPageLink(work.id, work.url, index) }
  })
}

export async function openEarlyWork(id: string) {
  const work = earlyWorks.find((row) => row.id === id)
  if (!work?.sections) throw Error('This title has no bundled text.')
  return sections(work, (await volumeData(numberFor(id)))[id])
}

export async function* earlyBooks(signal?: AbortSignal) {
  for (let n = 0; n < 8; n++) {
    signal?.throwIfAborted()
    const data = await volumeData(n, signal)
    for (const work of earlyWorks) {
      if (work.sections && numberFor(work.id) === n) yield { work, parts: sections(work, data[work.id]) }
    }
  }
}
