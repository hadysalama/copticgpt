import { useSyncExternalStore } from 'react'
import { packFiles, voicePacks, voiceCache, voiceRoot, type Pack, type Part, type Lang } from './voiceCore.ts'
import { bytesToHex } from '@noble/hashes/utils.js'
import { sha256 } from '@noble/hashes/sha2.js'

type Installed = Record<Pack, boolean>
type Settings = { language: Lang; speed: number; preferred: 'auto' | 'device' | 'kokoro' | 'piper' }
type Status = Settings &
  Installed & { download?: Pack; lastPack?: Pack; progress: number; notice?: string; hasFiles: boolean }
const preferencesKey = 'coptic.voice'
function preferences(): Settings {
  const values: Settings = { language: 'auto', speed: 1, preferred: 'auto' }
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey) ?? '{}')
    if (['auto', 'en', 'ar'].includes(saved.language)) values.language = saved.language
    if (['auto', 'device', 'kokoro', 'piper'].includes(saved.preferred)) values.preferred = saved.preferred
    if ([0.85, 1, 1.15, 1.3].includes(saved.speed)) values.speed = saved.speed
  } catch {
    /* Memory-only settings are fine when browser storage is restricted. */
  }
  return values
}
const listeners = new Set<() => void>()
let status: Status = {
  ...preferences(),
  reading: false,
  dictation: false,
  piper: false,
  progress: 0,
  hasFiles: false,
}
let active: AbortController | undefined
let generation = 0
function notify(next: Partial<Status>) {
  status = { ...status, ...next }
  listeners.forEach((f) => f())
}
export function setSpeechPreferences(values: Partial<Settings>) {
  notify(values)
  const { language, preferred, speed } = status
  try {
    localStorage.setItem(preferencesKey, JSON.stringify({ language, preferred, speed }))
  } catch {
    /* tab only */
  }
}
export const getVoiceStatus = () => status
function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) void updatePacks()
  return () => {
    listeners.delete(listener)
  }
}
export function useVoiceStatus() {
  return useSyncExternalStore(subscribe, getVoiceStatus)
}

async function exists(cache: Cache, asset: Part) {
  const result = await cache.match(voiceRoot + asset.path)
  return result?.headers.get('X-Coptic-Hash') === asset.hash
}
const missing = { reading: false, dictation: false, piper: false, hasFiles: false }
async function updatePacks() {
  const id = ++generation
  try {
    if (!globalThis.caches || !(await caches.has(voiceCache))) {
      if (id === generation) notify(missing)
      return
    }
    const cache = await caches.open(voiceCache)
    const present = new Set<string>()
    const files = new Set(voicePacks.flatMap(packFiles))
    await Promise.all(
      [...files].map(async (asset) => {
        if (await exists(cache, asset)) present.add(asset.path)
      }),
    )
    const installed = (pack: Pack) => packFiles(pack).every((asset) => present.has(asset.path))
    if (id === generation)
      notify({
        dictation: installed('dictation'),
        reading: installed('reading'),
        piper: installed('piper'),
        hasFiles: present.size > 0,
      })
  } catch {
    if (id === generation) notify(missing)
  }
}

class DownloadError extends Error {}
async function downloadPart(
  cache: Cache,
  asset: Part,
  signal: AbortSignal,
  progress: (bytes: number) => void,
) {
  signal.throwIfAborted()
  if (await exists(cache, asset)) {
    progress(asset.size)
    return
  }
  // A cancellation can arrive while Cache Storage checks for a saved part.
  signal.throwIfAborted()
  const controller = new AbortController()
  const stop = () => controller.abort()
  signal.addEventListener('abort', stop, { once: true })
  let timeout = setTimeout(stop, 45000)
  try {
    const response = await fetch(asset.url, {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok || !response.body)
      throw new DownloadError('A voice download is unavailable. Try again in a few minutes.')
    const hash = sha256.create()
    const stream = response.body.getReader()
    const parts: Blob[] = []
    let read = 0,
      reported = 0
    while (true) {
      clearTimeout(timeout)
      timeout = setTimeout(stop, 45000)
      const { done, value } = await stream.read()
      if (done) break
      read += value.length
      if (read > asset.size) throw new DownloadError('Unexpected voice file size. Try again later.')
      hash.update(value)
      parts.push(new Blob([value]))
      if (read - reported >= 524288) {
        progress(read - reported)
        reported = read
      }
    }
    clearTimeout(timeout)
    if (read !== asset.size || bytesToHex(hash.digest()) !== asset.hash)
      throw new DownloadError('A voice file did not match the expected download. Try again later.')
    signal.throwIfAborted()
    const type = asset.path.endsWith('.json') ? 'application/json' : 'application/octet-stream'
    const file = new Blob(parts, { type })
    await cache.put(
      voiceRoot + asset.path,
      new Response(file, {
        headers: { 'Content-Type': type, 'Content-Length': String(asset.size), 'X-Coptic-Hash': asset.hash },
      }),
    )
    progress(read - reported)
  } finally {
    clearTimeout(timeout)
    controller.abort()
    signal.removeEventListener('abort', stop)
  }
}
export function cancelVoiceDownload() {
  active?.abort()
}

export async function installSpeech(pack: Pack) {
  if (active) return
  active = new AbortController()
  const { signal } = active
  notify({ download: pack, lastPack: pack, progress: 0, notice: 'Checking available storage…' })
  try {
    if (!globalThis.caches || !navigator.serviceWorker?.controller)
      throw new DownloadError('Wait for offline setup to finish, then reopen the app while online.')
    const cache = await caches.open(voiceCache)
    const files = packFiles(pack)
    const needed = (
      await Promise.all(files.map(async (f) => ((await exists(cache, f)) ? 0 : f.size)))
    ).reduce((a, b) => a + b, 0)
    const space = await navigator.storage?.estimate?.().catch(() => undefined)
    if (space?.quota && space.usage != null && space.quota - space.usage < needed)
      throw new DownloadError('Free more browser storage first, then try again.')
    const total = files.reduce((n, f) => n + f.size, 0)
    let read = 0
    for (const file of files)
      await downloadPart(cache, file, signal, (n) => {
        read += n
        notify({ progress: read / total, notice: 'Downloading and verifying…' })
      })
    signal.throwIfAborted()
    await updatePacks()
    if (!status[pack]) throw new DownloadError('Could not save voice files. Check available storage.')
    if (pack !== 'dictation') setSpeechPreferences({ preferred: pack === 'piper' ? 'piper' : 'kokoro' })
    notify({
      notice:
        pack === 'dictation'
          ? 'Whisper is ready. Tap the microphone to dictate.'
          : (pack === 'piper' ? 'Piper' : 'Kokoro') + ' is ready. Tap a speaker below an answer.',
    })
  } catch (err) {
    await updatePacks()
    notify({
      notice: signal.aborted
        ? 'Download canceled. Verified files are saved for your next try.'
        : err instanceof DownloadError
          ? err.message
          : err instanceof DOMException && err.name === 'QuotaExceededError'
            ? 'Free more storage and try again.'
            : 'Voice download interrupted. Reconnect and try again to reuse verified files.',
    })
  } finally {
    active = undefined
    notify({ download: undefined, progress: 0 })
  }
}

export async function clearSpeech() {
  if (active) return
  try {
    ++generation
    await caches.delete(voiceCache)
    setSpeechPreferences({ preferred: 'auto' })
    notify({ ...missing, lastPack: undefined, notice: 'Downloaded voice files removed.' })
  } catch {
    notify({ lastPack: undefined, notice: 'Could not remove the voice files. Check site storage.' })
  }
}
