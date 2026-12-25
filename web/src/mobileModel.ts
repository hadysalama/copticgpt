import { Capacitor, registerPlugin } from '@capacitor/core'

type Installation = { installed: boolean; name?: string; size?: number }
type Engine = {
  status(): Promise<Installation>
  pick(): Promise<Installation>
  generate(args: { system: string; prompt: string }): Promise<{ text: string }>
  cancel(): Promise<void>
  unload(): Promise<void>
  remove(): Promise<void>
}
const plugin = registerPlugin<Engine>('CopticLiteRT')
export const hasNativeEngine = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CopticLiteRT')

// A private path or a custom filename must not appear in an answer or a share.
export function describeNativeModel(model: Installation) {
  if (
    !model.installed ||
    typeof model.size !== 'number' ||
    !Number.isSafeInteger(model.size) ||
    model.size <= 0
  )
    return
  const gemma = /gemma[-_. ]?4[-_. ]?(e[24]b)\b/i.exec(model.name ?? '')
  const name = gemma
    ? 'Gemma 4 ' + gemma[1].toUpperCase() + ' · LiteRT'
    : /qwen3[-_. ]0\.6b(?:[\W_]|$)/i.test(model.name ?? '')
      ? 'Qwen3 0.6B · LiteRT'
      : 'On-device LiteRT'
  return { name, size: model.size, hash: 'device-litert', device: true }
}

export async function localInstallation() {
  if (!hasNativeEngine) return
  return describeNativeModel(await plugin.status())
}

export async function pickLocalModel(signal: AbortSignal, engine: Pick<Engine, 'pick' | 'cancel'> = plugin) {
  signal.throwIfAborted()
  const cancel = () => void engine.cancel().catch(() => {})
  signal.addEventListener('abort', cancel, { once: true })
  try {
    // Wait for native cleanup. If the commit already won the race, display
    // the installed model even when Cancel was tapped just before its reply.
    return describeNativeModel(await engine.pick())
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
export async function removeLocalInstallation() {
  if (hasNativeEngine) await plugin.remove()
}
export async function unloadLocalEngine() {
  if (hasNativeEngine) await plugin.unload().catch(() => {})
}

// Only a local prompt and its result cross the bridge. Multi-gigabyte model
// weights are selected, checked and read on the native side.
export async function generateLocal(
  messages: { role: string; content: string }[],
  signal: AbortSignal,
  engine: Pick<Engine, 'generate' | 'cancel'> = plugin,
) {
  signal.throwIfAborted()
  const system = String(messages[0]?.content ?? '')
  const turns = messages.slice(1)
  if (!system || messages[0].role !== 'system' || turns.at(-1)?.role !== 'user')
    throw Error('Missing prompt.')
  const prompt =
    turns.length === 1
      ? String(turns[0].content)
      : turns
          .map(
            ({ role, content }) =>
              (role === 'assistant' ? 'Earlier answer: ' : 'Question: ') + String(content),
          )
          .join('\n\n')
  const cancel = () => {
    void engine.cancel().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const response = await engine.generate({ system, prompt })
    signal.throwIfAborted()
    const answer = response.text
      .replace(/^[\s\S]*<\/think>/iu, '')
      .replace(/<think>[\s\S]*/iu, '')
      .trim()
    if (!answer) throw Error('Empty answer')
    return answer
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
