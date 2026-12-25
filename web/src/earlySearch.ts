import type { EarlyHit } from './earlyScan.ts'
import type { Turn } from './library.ts'

export type { EarlyHit }

export async function searchEarlyTexts(query: string, signal?: AbortSignal): Promise<EarlyHit[]> {
  signal?.throwIfAborted()
  if (!query.trim() || query.length > 160) return []
  if (typeof Worker === 'undefined') return (await import('./earlyScan.ts')).scanEarlyTexts(query, signal)
  const worker = new Worker(new URL('./earlySearch.worker.ts', import.meta.url), { type: 'module' })
  let cancel: () => void
  try {
    return await new Promise<EarlyHit[]>((resolve, reject) => {
      cancel = () => reject(new DOMException('Search cancelled', 'AbortError'))
      signal?.addEventListener('abort', cancel, { once: true })
      const fail = () => reject(Error('Could not search the downloaded writings.'))
      worker.onerror = fail
      worker.onmessageerror = fail
      worker.onmessage = ({ data }) => (Array.isArray(data) ? resolve(data) : fail())
      worker.postMessage(query)
    })
  } finally {
    signal?.removeEventListener('abort', cancel!)
    worker.terminate()
  }
}

export function earlySearchTerm(question: string) {
  return /^(?:please )?(?:(?:search|find in) (?:the )?(?:early (?:church )?writings|(?:early )?(?:church )?fathers|ecfs?|patristics)(?: for)?|ابحث في كتابات الآباء(?: عن)?)(?:\s*[:：]\s*|\s+)(.+)$/isu
    .exec(question.trim())?.[1]
    .trim()
}

export async function earlySearchTurn(question: string, term: string, signal?: AbortSignal): Promise<Turn> {
  const ar = /[\u0621-\u064a]/.test(question)
  const rows = (await searchEarlyTexts(term, signal)).slice(0, 5)
  return {
    question,
    model: 'Early Church writings',
    kind: 'Offline',
    answer: rows.length
      ? rows.map(({ snippet }, i) => snippet + ' [' + (i + 1) + ']').join('\n\n')
      : ar
        ? 'لم أجد نصًا مطابقًا. جرّب عبارة قصيرة بالإنجليزية في كتابات الآباء المتاحة دون اتصال.'
        : 'No matches in the downloaded writings. Try a shorter phrase in English.',
    sources: rows.map(({ source }) => source),
    links: rows.map(({ url }) => url),
  }
}
