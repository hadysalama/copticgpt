import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { semanticCache, semanticRoot, semanticFiles, semanticBytes, dimensions } from './semanticCore.ts'

type ModelFile = (typeof semanticFiles)[number]
type Status = {
  mode: 'checking' | 'idle' | 'downloading' | 'removing'
  ready: boolean
  saved: number
  progress: number
  notice?: string
}
let status: Status = { mode: 'checking', ready: false, saved: 0, progress: 0 }
let active: AbortController | undefined
let revision = 0
const listeners = new Set<() => void>()
const update = (values: Partial<Status>) => {
  status = { ...status, ...values }
  listeners.forEach((f) => f())
}
export const semanticStatus = () => status
export function watchSemantic(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

async function present(cache: Cache, asset: ModelFile) {
  const res = await cache.match(semanticRoot + asset.path)
  return (
    res?.headers.get('X-Coptic-Hash') === asset.hash &&
    Number(res.headers.get('Content-Length')) === asset.size
  )
}
async function storedBytes() {
  if (!globalThis.caches || !(await caches.has(semanticCache))) return 0
  const cache = await caches.open(semanticCache)
  const sizes = await Promise.all(
    semanticFiles.map(async (asset) => ((await present(cache, asset)) ? asset.size : 0)),
  )
  return sizes.reduce((a, b) => a + b, 0)
}

// No model request, worker start or user data access during readiness checks.
export async function semanticReady(): Promise<boolean> {
  const id = revision
  const saved = await storedBytes().catch(() => 0)
  if (id !== revision || active || status.mode === 'removing') return false
  const ready = saved === semanticBytes
  if (status.mode === 'checking' || status.saved !== saved)
    update({ mode: 'idle', ready, saved, notice: undefined })
  return ready
}

class SetupError extends Error {}
async function downloadFile(
  cache: Cache,
  asset: ModelFile,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  signal.throwIfAborted()
  const request = new AbortController()
  const abort = () => request.abort()
  signal.addEventListener('abort', abort, { once: true })
  let timer = setTimeout(abort, 45000)
  try {
    const response = await fetch(asset.url, {
      signal: request.signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!response.ok || !response.body)
      throw new SetupError('The search model is unavailable. Try again later.')
    const reader = response.body.getReader()
    const chunks: Blob[] = []
    const digest = sha256.create()
    let read = 0,
      reported = 0
    while (true) {
      clearTimeout(timer)
      timer = setTimeout(abort, 45000)
      const { value, done } = await reader.read()
      if (done) break
      read += value.length
      if (read > asset.size) throw new SetupError('A search file had an unexpected size. Try again later.')
      chunks.push(new Blob([value]))
      digest.update(value)
      if (read - reported >= 524288) {
        progress(read)
        reported = read
      }
    }
    clearTimeout(timer)
    signal.throwIfAborted()
    if (read !== asset.size || bytesToHex(digest.digest()) !== asset.hash)
      throw new SetupError('A search file failed verification. Try again later.')
    await cache.put(
      semanticRoot + asset.path,
      new Response(new Blob(chunks), {
        headers: {
          'Content-Length': String(asset.size),
          'Content-Type': asset.path.endsWith('.json') ? 'application/json' : 'application/octet-stream',
          'X-Coptic-Hash': asset.hash,
        },
      }),
    )
  } finally {
    clearTimeout(timer)
    request.abort()
    signal.removeEventListener('abort', abort)
  }
}
export function cancelSemanticDownload() {
  active?.abort()
}
export async function installSemantic() {
  if (active || status.mode === 'removing') return
  active = new AbortController()
  const { signal } = active
  ++revision
  update({ mode: 'downloading', progress: 0, ready: false, notice: 'Checking storage…' })
  let notice = 'Download interrupted. Reconnect and retry to reuse verified files.'
  try {
    if (!globalThis.caches || !navigator.serviceWorker?.controller)
      throw new SetupError('Reopen the app online to finish offline setup first.')
    const cache = await caches.open(semanticCache)
    let saved = await storedBytes()
    const storage = await navigator.storage?.estimate?.().catch(() => undefined)
    if (storage?.quota && storage.usage != null && storage.quota - storage.usage < semanticBytes - saved)
      throw new SetupError('Free more space on this device before downloading the search model.')
    update({ notice: 'Downloading and checking model files…', progress: saved / semanticBytes })
    for (const file of semanticFiles) {
      signal.throwIfAborted()
      if (await present(cache, file)) continue
      await downloadFile(cache, file, signal, (n) => update({ progress: (saved + n) / semanticBytes }))
      saved += file.size
      update({ progress: saved / semanticBytes })
    }
    signal.throwIfAborted()
    notice = 'Could not save the model. Check device storage.'
  } catch (e) {
    notice = signal.aborted
      ? 'Download canceled. Retry to reuse verified files.'
      : e instanceof SetupError
        ? e.message
        : e instanceof DOMException && e.name === 'QuotaExceededError'
          ? 'Free more space and try again.'
          : notice
  } finally {
    const saved = await storedBytes().catch(() => 0)
    active = undefined
    const ready = saved === semanticBytes
    update({
      mode: 'idle',
      ready,
      saved,
      notice: ready ? 'The search model is ready offline.' : notice,
      progress: 0,
    })
  }
}

type Job = {
  text: string
  signal?: AbortSignal
  resolve: (v: Float32Array) => void
  reject: (e: Error) => void
  abort: () => void
}

const queue: Job[] = []
let current: Job | undefined
let worker: Worker | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let timeout: ReturnType<typeof setTimeout> | undefined
const canceled = () => new DOMException('Search canceled.', 'AbortError')
const unavailable = () => new Error('Could not start local search. Try again or reinstall the search model.')
function dropWorker() {
  clearTimeout(idle)
  worker?.terminate()
  worker = undefined
}
function finish(job: Job, result: Float32Array | Error) {
  if (job !== current) return
  clearTimeout(timeout)
  if (worker) {
    worker.onmessage = null
    worker.onerror = null
    worker.onmessageerror = null
  }
  current = undefined
  job.signal?.removeEventListener('abort', job.abort)
  if (result instanceof Float32Array) {
    idle = setTimeout(dropWorker, 60000)
    job.resolve(result)
  } else {
    dropWorker()
    job.reject(result)
  }
  void runNext()
}

// Serialize queries in a single worker to bound memory. Canceling a running
// inference terminates that worker. Queued questions can still run independently.
async function runNext() {
  if (current || !queue.length) return
  const job = queue.shift()!
  current = job
  try {
    const ready = await semanticReady()
    if (job !== current) return
    if (!ready || !navigator.serviceWorker?.controller)
      return finish(job, new Error('Download the offline search model first.'))
    clearTimeout(idle)
    worker ??= new Worker(new URL('./semanticEngine.worker.ts', import.meta.url), {
      type: 'module',
      name: 'Offline library search',
    })
    worker.onerror = (event) => {
      event.preventDefault()
      finish(job, unavailable())
    }
    worker.onmessageerror = () => finish(job, unavailable())
    worker.onmessage = ({ data }) =>
      finish(
        job,
        data instanceof Float32Array && data.length === dimensions && data.every(Number.isFinite)
          ? data
          : unavailable(),
      )
    timeout = setTimeout(() => finish(job, unavailable()), 120000)
    worker.postMessage(job.text)
  } catch {
    finish(job, unavailable())
  }
}
export function encodeQuestion(text: string, signal?: AbortSignal): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(canceled())
    if (!text.trim()) return reject(Error('Enter a question first.'))
    const job: Job = {
      text,
      signal,
      resolve,
      reject,
      abort() {
        if (current === job) return finish(job, canceled())
        const index = queue.indexOf(job)
        if (index !== -1) {
          queue.splice(index, 1)
          reject(canceled())
        }
      },
    }
    signal?.addEventListener('abort', job.abort, { once: true })
    queue.push(job)
    void runNext()
  })
}
export function releaseSemantic() {
  for (const job of queue.splice(0)) {
    job.signal?.removeEventListener('abort', job.abort)
    job.reject(canceled())
  }
  if (current) finish(current, canceled())
  dropWorker()
}
export async function removeSemantic() {
  if (active || status.mode === 'removing') return
  ++revision
  update({ mode: 'removing', ready: false, notice: 'Removing the search model…' })
  releaseSemantic()
  try {
    await caches.delete(semanticCache)
    update({ mode: 'idle', saved: 0, notice: 'Search model removed. Your imported library is unchanged.' })
  } catch {
    const saved = await storedBytes().catch(() => 0)
    update({
      mode: 'idle',
      saved,
      ready: saved === semanticBytes,
      notice: 'Could not remove the model. Check site storage.',
    })
  }
}
