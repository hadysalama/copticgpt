import { Capacitor, registerPlugin } from '@capacitor/core'
import { generateLocal } from './mobileModel.ts'

export type SystemState = 'ready' | 'downloadable' | 'downloading' | 'disabled' | 'unavailable'
type Device = {
  status(): Promise<{ state: SystemState }>
  prepare(): Promise<{ state: SystemState }>
  generate(args: { system: string; prompt: string }): Promise<{ text: string }>
  cancel(): Promise<void>
  unload(): Promise<void>
}
type LocalSession = {
  prompt(input: string, options: { signal: AbortSignal }): Promise<string>
  destroy(): void
}
type BrowserEngine = {
  availability(): Promise<string>
  create(options: {
    signal: AbortSignal
    initialPrompts?: { role: 'system'; content: string }[]
    monitor?: (monitor: EventTarget) => void
  }): Promise<LocalSession>
}

const platform = Capacitor.getPlatform()
const plugin = registerPlugin<Device>('CopticSystemAI')
const native =
  platform === 'ios' && Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CopticSystemAI')
const browser =
  !Capacitor.isNativePlatform() && globalThis.isSecureContext
    ? (globalThis as { LanguageModel?: BrowserEngine }).LanguageModel
    : undefined
export const systemName = native
  ? 'Apple Intelligence'
  : browser && typeof browser.availability === 'function' && typeof browser.create === 'function'
    ? 'Browser AI'
    : undefined
export const systemID = 'device-system'
export const systemModel = systemName
  ? { name: systemName, hash: systemID, size: 0, system: true as const }
  : undefined

export function systemState(value: unknown): SystemState {
  switch (value) {
    case 'available':
    case 'ready':
      return 'ready'
    case 'downloadable':
    case 'downloading':
    case 'disabled':
      return value
    default:
      return 'unavailable'
  }
}
export async function systemStatus(): Promise<SystemState> {
  try {
    return systemState(native ? (await plugin.status()).state : await browser?.availability())
  } catch {
    return 'unavailable'
  }
}

// Only the setup button can request a system download. Opening settings,
// sending a question and restoring a preference never call this method.
export async function prepareSystem(signal: AbortSignal, progress: (pct: number) => void) {
  signal.throwIfAborted()
  if (native) {
    const stop = () => {
      void plugin.cancel().catch(() => {})
    }
    signal.addEventListener('abort', stop, { once: true })
    try {
      const result = await plugin.prepare()
      signal.throwIfAborted()
      return systemState(result.state)
    } finally {
      signal.removeEventListener('abort', stop)
    }
  }
  if (!browser) return 'unavailable'
  const session = await browser.create({
    signal,
    monitor: (m) =>
      m.addEventListener('downloadprogress', (event) => {
        const value = (event as ProgressEvent).loaded
        if (!signal.aborted && Number.isFinite(value)) progress(Math.max(0, Math.min(1, value)))
      }),
  })
  session.destroy()
  signal.throwIfAborted()
  return systemStatus()
}

export async function unloadSystem() {
  if (native) await plugin.unload().catch(() => {})
}

// No session survives an answer. Leave the transcript and credentials out
// of the platform's model cache and let the caller supply selected context.
export async function answerWithBrowser(
  engine: BrowserEngine,
  { system, prompt }: { system: string; prompt: string },
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  if (systemState(await engine.availability()) !== 'ready') throw Error('Model unavailable')
  signal.throwIfAborted()
  const session = await engine.create({ signal, initialPrompts: [{ role: 'system', content: system }] })
  try {
    signal.throwIfAborted()
    const text = await session.prompt(prompt, { signal })
    signal.throwIfAborted()
    return { text }
  } finally {
    session.destroy()
  }
}

export function generateSystem(messages: { role: string; content: string }[], signal: AbortSignal) {
  if (native) return generateLocal(messages, signal, plugin)
  if (!browser) throw Error('No on-device model')
  return generateLocal(messages, signal, {
    generate: (input) => answerWithBrowser(browser, input, signal),
    async cancel() {
      /* Browser sessions share the caller's abort signal. */
    },
  })
}
