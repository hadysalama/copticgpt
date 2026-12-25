import { useEffect, useSyncExternalStore } from 'react'
import type { BookAction, BookAnswer } from './privateBooks.worker.ts'
import type { LibraryInfo, Match } from './libraryIndex.ts'
import type { Turn } from './library.ts'
import { openedLibrary, type LibraryOffer } from './mobileFiles.ts'
import { offlineCommentaries } from './offlineFathers.ts'
import { bibleLanguage, findReference } from './offlineStudy.ts'
import { semanticReady, encodeQuestion, releaseSemantic } from './semantic.ts'

type LibraryState = {
  info?: LibraryInfo
  state: 'idle' | 'checking' | 'installing' | 'removing'
  progress: number
  message?: string
}
let snapshot: LibraryState = { state: 'idle', progress: 0 }
let importer: AbortController | undefined
const subscribers = new Set<() => void>()
const subscribe = (listener: () => void) => {
  subscribers.add(listener)
  return () => {
    subscribers.delete(listener)
  }
}
const update = (change: Partial<LibraryState>) => {
  snapshot = { ...snapshot, ...change }
  subscribers.forEach((f) => f())
}

function action(data: BookAction, signal?: AbortSignal, start = 0): Promise<BookAnswer> {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./privateBooks.worker.ts', import.meta.url), { type: 'module' })
    const cleanup = () => {
      signal?.removeEventListener('abort', cancel)
      worker.terminate()
    }
    const cancel = () => {
      if (data.op === 'install') worker.postMessage({ op: 'cancel' })
      else {
        cleanup()
        reject(signal?.reason)
      }
    }
    worker.onmessage = ({ data }: MessageEvent<BookAnswer>) => {
      if (data.progress != null) {
        update({ progress: start + data.progress * (1 - start) })
        return
      }
      cleanup()
      if (data.error) reject(new Error(data.error))
      else resolve(data)
    }
    worker.onerror = (err) => {
      err.preventDefault()
      cleanup()
      reject(new Error('Local book search stopped. Reopen the app and try again.'))
    }
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      worker.postMessage(data)
    } catch (err) {
      cleanup()
      reject(err)
    }
  })
}
async function check() {
  if (snapshot.state !== 'idle') return
  update({ state: 'checking' })
  try {
    const { info } = await action({ op: 'info' })
    update({ info })
  } catch {
    update({ message: 'Allow site storage to use your own library.' })
  } finally {
    update({ state: 'idle' })
  }
}
export function usePrivateBooks() {
  const state = useSyncExternalStore(subscribe, () => snapshot)
  useEffect(() => {
    void check()
  }, [])
  return state
}
export async function importBooks(input: File | LibraryOffer) {
  if (snapshot.state !== 'idle') return
  importer = new AbortController()
  update({ state: 'installing', progress: 0, message: undefined })
  try {
    const start = input instanceof File ? 0 : 0.2
    const file =
      input instanceof File
        ? input
        : await openedLibrary(input, importer.signal, (loaded) => update({ progress: start * loaded }))
    const { info } = await action({ op: 'install', file }, importer.signal, start)
    update({ info, message: 'Your books are ready offline.' })
  } catch (e) {
    update({
      message: importer.signal.aborted
        ? 'Import canceled.'
        : e instanceof Error
          ? e.message
          : 'Could not read the file.',
    })
  } finally {
    importer = undefined
    update({ state: 'idle', progress: 0 })
  }
}
export const cancelImport = () => importer?.abort()
export async function clearBooks() {
  if (snapshot.state !== 'idle') return
  update({ state: 'removing', message: 'Removing books…' })
  try {
    await action({ op: 'remove' })
    releaseSemantic()
    update({ info: undefined, message: 'The imported library was removed from this browser.' })
  } catch {
    update({ message: 'Could not remove the library. Close other tabs and try again.' })
  } finally {
    update({ state: 'idle' })
  }
}
type BookResult = { matches: Match[]; byMeaning: boolean; notice?: string }
function pageNote(ar: boolean) {
  return ar
    ? 'هذه صفحات من مكتبتك تشير إلى الآية. قد تكون بعض الإحالات في الحواشي.'
    : 'These pages in your library refer to the passage. Some references may be in footnotes.'
}
export async function searchBooks(query: string, signal: AbortSignal, byMeaning = true): Promise<BookResult> {
  const info = snapshot.info ?? (await action({ op: 'info' }, signal)).info
  if (!info) throw new Error('Open Offline tools and import a library file first.')
  if (!query.trim() || query.length > 1000)
    throw new Error('Enter a short phrase or question to search your books.')
  // Numeric chapter and verse tokens alone are poor search terms. Prefer the
  // verified bibliography, without running an embedding model for a citation.
  if (/[0-9٠-٩۰-۹]\s*[:.：]\s*[0-9٠-٩۰-۹]/u.test(query)) {
    const found = await findReference(query, bibleLanguage(query)).catch(() => undefined)
    const { fathers, modern } = await offlineCommentaries(query, found?.ref ?? query).catch(() => ({
      fathers: [],
      modern: [],
    }))
    const refs = [
      ...fathers.slice(0, 25 - modern.length),
      ...modern.map(({ source, url, verse }) => ({ source, url, verse })),
    ]
    signal.throwIfAborted()
    if (refs.length) {
      const { matches = [] } = await action({ op: 'pages', id: info.id, refs: refs.slice(0, 25) }, signal)
      if (matches.length)
        return { matches, byMeaning: false, notice: pageNote(/[\u0621-\u064a]/.test(query)) }
    }
  }
  let vector: Float32Array | undefined, notice: string | undefined
  if (byMeaning && info.semantic && (await semanticReady())) {
    try {
      vector = await encodeQuestion(query, signal)
    } catch {
      signal.throwIfAborted()
      notice = 'The search model could not start. Showing keyword matches.'
    }
  }
  const { matches = [] } = await action({ op: 'search', query, id: info.id, vector }, signal)
  return { matches, byMeaning: !!vector, notice }
}
export function bookTurn(query: string, matches: Match[], byMeaning: boolean): Turn {
  const ar = /[\u0621-\u064a]/.test(query)
  const references = !!matches[0]?.verse
  return {
    kind: 'Offline',
    model: references
      ? matches.some((m) => m.source.startsWith('Fr. '))
        ? 'Commentaries'
        : 'Church Fathers'
      : byMeaning
        ? 'Local semantic search'
        : 'Local book search',
    question: query,
    answer: matches.length
      ? (references ? pageNote(ar) + '\n\n' : '') +
        matches.map(({ passage }, i) => passage + ' [' + (i + 1) + ']').join('\n\n')
      : ar
        ? 'لم أجد هذه الكلمات في مكتبتك. جرّب عبارة أقصر.'
        : 'No matching passages in your imported library. Try a shorter phrase.',
    sources: matches.map((m) => m.source),
    links: references ? matches.map((m) => m.url ?? null) : undefined,
  }
}

export function privateRequest(question: string, offline = true) {
  const text = question.trim()
  // Leave a general "search the library" in cloud mode for the public collection.
  if (
    !offline &&
    !/^(?:please )?(?:(?:search|ask|find in) (?:my |(?:the )?(?:offline|local|imported) )|(?:ابحث في|اسأل) (?:مكتبتي|كتبي))/iu.test(
      text,
    )
  )
    return
  const match =
    /^(?:please )?(?:(search|ask|find in) (?:my |the )?(?:offline |local |imported )?(?:books|library)(?: for| about)?|(?:ابحث في|اسأل) (?:مكتبتي|كتبي)(?: عن)?)(?:\s*[:：]\s*|\s+)(.+)$/isu.exec(
      text,
    )
  return match
    ? { term: match[2].trim(), explain: match[1]?.toLowerCase() === 'ask' || text.startsWith('اسأل') }
    : undefined
}
