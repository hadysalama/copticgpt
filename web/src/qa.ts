import { durations, faults, volumes, type QAEvent } from './qa-schema.ts'

// Ephemeral, per-page grouping. Never inspect field values, key events, URLs,
// DOM labels, clipboard data, provider payloads, stacks or exception messages.
let session = ''
let endpoint = '/api/qa'
let timer: ReturnType<typeof setTimeout> | undefined
let pending: QAEvent[] = []
let edits = 0
let firstEdit = 0
let active = true
let started = false
let lastSend = -Infinity
function duration(start: number) {
  const ms = performance.now() - start
  return durations[ms < 1000 ? 0 : ms < 5000 ? 1 : ms < 15000 ? 2 : ms < 30000 ? 3 : ms < 60000 ? 4 : 5]
}
function flush() {
  clearTimeout(timer)
  timer = undefined
  if (!pending.length || !session || !active || !navigator.onLine) return
  const events = pending
  pending = []
  lastSend = performance.now()
  const platform = /iPhone|iPad|iPod/.test(navigator.userAgent)
    ? 'ios'
    : /Android/.test(navigator.userAgent)
      ? 'android'
      : 'other'
  try {
    void fetch(endpoint, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, platform, events }),
    }).catch(() => {})
  } catch {
    /* Telemetry cannot interrupt a chat. */
  }
}
export function qa(type: QAEvent['type'], mode?: QAEvent['mode'], start?: number, fault?: QAEvent['fault']) {
  if (!active || !session || !navigator.onLine) return
  const entry: QAEvent = { type, mode, duration: start == null ? undefined : duration(start), fault }
  if (type === 'draft') entry.volume = volumes[edits <= 5 ? 0 : edits <= 20 ? 1 : edits <= 100 ? 2 : 3]
  if (pending.length >= 32) pending.shift()
  pending.push(entry)
  if (fault) {
    clearTimeout(timer)
    timer = undefined
  }
  if (timer === undefined)
    timer = setTimeout(flush, Math.max(fault ? 250 : 5000, 5000 - (performance.now() - lastSend)))
}
export function qaMode(local: boolean) {
  active = !local
  if (!active) {
    pending = []
    edits = 0
    clearTimeout(timer)
    timer = undefined
  }
}
export function draftEdit() {
  if (!session || !active) return
  if (!edits) firstEdit = performance.now()
  edits++
}
export function resetDraft(submit = false) {
  if (submit && edits) qa('draft', undefined, firstEdit)
  edits = 0
}
export function qaFault(
  type: 'error' | 'render_error' | 'render_recovery' | 'rejection' | 'asset_error',
  error: unknown,
) {
  const fault = faults.find((f) => error instanceof Error && f === error.name) ?? 'Other'
  qa(type, undefined, undefined, fault)
}
export function startQA(nativeOrigin?: string) {
  if (started) return
  if (nativeOrigin !== undefined) {
    if (!['https://copticgpt-dev.vercel.app', 'https://copticgpt-test.vercel.app'].includes(nativeOrigin))
      return
    endpoint = nativeOrigin + '/api/qa'
  } else if (!window.isSecureContext || !/^https?:$/.test(location.protocol)) return
  started = true
  try {
    session = crypto.randomUUID()
  } catch {
    return
  }
  qa('open')
  window.addEventListener(
    'error',
    (e) => {
      if (e.target !== window) qaFault('asset_error', undefined)
      else qaFault('error', e.error)
    },
    true,
  )
  window.addEventListener('unhandledrejection', (e) => qaFault('rejection', e.reason))
  window.addEventListener('vite:preloadError', () => qaFault('asset_error', undefined))
  window.addEventListener('online', () => qa('online'))
  window.addEventListener('load', () => qa('page_load', undefined, 0), { once: true })
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      qa('hidden')
      flush()
    } else qa('resume')
  })
  document.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return
      const button = event.target.closest('button,a,summary')
      if (!button) return
      if (button.matches('a')) qa('link')
      else if (button.matches('.icon[aria-label="Open menu"]')) qa('menu')
      else if (button.matches('.icon[aria-label*="Close"]')) qa('close')
      else if (button.matches('[aria-label="Light mode"],[aria-label="Dark mode"]')) qa('theme')
      else if (button.matches('[aria-label="Save answer"]')) qa('bookmark')
      else if (button.matches('.requestRef')) qa('copy')
      else qa('control')
    },
    true,
  )
  document.addEventListener(
    'change',
    (event) => {
      if (event.target instanceof Element && event.target.matches('select,input[type="checkbox"]'))
        qa('change')
    },
    true,
  )
  if (
    typeof PerformanceObserver !== 'undefined' &&
    PerformanceObserver.supportedEntryTypes?.includes('event')
  ) {
    try {
      const observer = new PerformanceObserver((list) => {
        if (list.getEntries().some((e) => e.name === 'click' && e.duration >= 500)) qa('slow_interaction')
      })
      observer.observe({ type: 'event' })
    } catch {
      /* Optional browser capability. */
    }
  }
}
