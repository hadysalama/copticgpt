import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

// Only the system document picker chooses a destination. Never accept paths,
// URLs or MIME types from the model or from shared chat content.
const mimeTypes = {
  'CopticGPT.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'CopticGPT.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'CopticGPT.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'copticgpt.zip': 'application/zip',
  'coptic-agent.zip': 'application/zip',
}

type SaveFile = {
  saveFile(options: { name: string; mimeType: string; base64: string }): Promise<{ saved: boolean }>
}
const exportsPlugin = registerPlugin<SaveFile>('CopticFiles')

export async function saveMobileFile(name: string, blob: Blob, plugin = exportsPlugin) {
  if (!Object.hasOwn(mimeTypes, name) || !blob.size || blob.size > 8 * 1024 * 1024)
    throw Error('Choose a smaller document or share the text.')
  const mimeType = mimeTypes[name as keyof typeof mimeTypes]
  const bytes = new Uint8Array(await blob.arrayBuffer())
  // Encode complete triples. Avoid both a multi-megabyte argument list and
  // padding between segments.
  let base64 = ''
  const length = 3 * 8192
  for (let i = 0; i < bytes.length; i += length) {
    base64 += btoa(String.fromCharCode(...bytes.subarray(i, i + length)))
  }
  return (await plugin.saveFile({ name, mimeType, base64 })).saved
}

export type LibraryOffer = { id: string; name: string; size: number }
type Reader = {
  read(options: { id: string; offset: number; length: number }): Promise<{ base64: string }>
  finish(options: { id: string }): Promise<void>
}
type Incoming = Reader & {
  pending(): Promise<Partial<LibraryOffer>>
  addListener(event: 'available', fn: (event: { error?: string }) => void): Promise<PluginListenerHandle>
}
const library = registerPlugin<Incoming>('OfflineLibrary')

function valid(input: Partial<LibraryOffer>): input is LibraryOffer {
  return (
    typeof input.id === 'string' &&
    /^[\w-]{1,128}$/.test(input.id) &&
    typeof input.name === 'string' &&
    /^[^/\\\p{Cc}\p{Cf}]{1,245}\.(?:e5pack|jsonl\.gz)$/iu.test(input.name) &&
    typeof input.size === 'number' &&
    Number.isSafeInteger(input.size) &&
    input.size >= 16 &&
    input.size <= 1024 * 1024 * 1024
  )
}

export async function releaseOffer(offer: LibraryOffer, reader: Reader = library) {
  try {
    await reader.finish({ id: offer.id })
  } catch {
    // A suspended WebView can lose a bridge reply. Releasing by ID is safe
    // even if Files has already supplied a different selection.
    await reader.finish({ id: offer.id }).catch(() => {})
  }
}

// A cloud document provider can stall even after the user taps Cancel.
// Drain late bridge replies without tying the next import to their arrival.
async function untilCanceled<T>(pending: Promise<T>, signal: AbortSignal) {
  let stop!: () => void
  const canceled = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason ?? new DOMException('Canceled', 'AbortError'))
    if (signal.aborted) stop()
    else signal.addEventListener('abort', stop, { once: true })
  })
  try {
    return await Promise.race([pending, canceled])
  } finally {
    signal.removeEventListener('abort', stop)
  }
}

// Copy one bounded part across the native bridge at a time. The native
// plugin holds read-only access and supplies no path to the WebView.
// The normal worker will verify the archive before the old index is replaced.
export async function openedLibrary(
  offer: LibraryOffer,
  signal: AbortSignal,
  progress: (value: number) => void,
  reader: Reader = library,
) {
  if (!valid(offer)) throw Error('Choose an Epignosis library from Files.')
  const parts: Blob[] = []
  const { id, size, name } = offer
  try {
    for (let offset = 0; offset < size;) {
      signal.throwIfAborted()
      const length = Math.min(512 * 1024, size - offset)
      const { base64 } = await untilCanceled(reader.read({ id, offset, length }), signal)
      signal.throwIfAborted()
      if (typeof base64 !== 'string' || base64.length !== 4 * Math.ceil(length / 3)) throw Error()
      const raw = atob(base64)
      if (raw.length !== length) throw Error()
      const bytes = new Uint8Array(length)
      for (let i = 0; i < length; i++) bytes[i] = raw.charCodeAt(i)
      parts.push(new Blob([bytes]))
      offset += length
      progress(offset / size)
    }
    return new File(parts, name, { type: 'application/octet-stream' })
  } catch {
    signal.throwIfAborted()
    throw Error('Could not open the library. Try importing it from Files.')
  } finally {
    const released = releaseOffer(offer, reader)
    if (!signal.aborted) await untilCanceled(released, signal)
  }
}

const libraryError = 'Could not open the library. Try importing it from Files.'

export function listenForLibrary(
  accept: (offer: LibraryOffer | undefined) => void,
  fail: (message: string) => void,
  provider?: Pick<Incoming, 'pending' | 'finish' | 'addListener'>,
  page?: EventTarget & { readonly hidden: boolean },
) {
  if (!provider && (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('OfflineLibrary'))) return
  const source = provider ?? library
  const visibility = page ?? document
  let live = true
  let seen = ''
  let ticket = 0
  async function check(event?: { error?: string }) {
    if (!live) return
    if (event?.error) {
      if (event.error === 'multiple') fail('Open one Epignosis library at a time from Files.')
      else if (event.error === 'busy') fail('Finish or cancel the current import before opening another library.')
      else if (event.error === 'expired') fail('The library selection expired. Open the file again.')
      else fail(libraryError)
    }
    const job = ++ticket
    try {
      const offer = await source.pending()
      if (!live || job !== ticket || seen === offer?.id) return
      if (!offer?.id || !valid(offer)) {
        if (seen) accept(undefined)
        seen = ''
        if (offer?.id) {
          void source.finish({ id: offer.id }).catch(() => {})
          fail(libraryError)
        }
        return
      }
      seen = offer.id
      accept(offer)
    } catch {
      if (live && job === ticket) fail(libraryError)
    }
  }
  const listener = source.addListener('available', check)
  void listener
    .then(() => check())
    .catch(() => {
      if (live) fail(libraryError)
    })
  const resume = () => {
    if (!visibility.hidden) void check()
  }
  visibility.addEventListener('visibilitychange', resume)
  return () => {
    live = false
    visibility.removeEventListener('visibilitychange', resume)
    void listener.then((handle) => handle.remove()).catch(() => {})
  }
}
