import { Capacitor, registerPlugin } from '@capacitor/core'

interface Speaker {
  languages(): Promise<{ languages: string[] }>
  speak(options: {
    id: string
    language: string
    text: string
    speed: number
  }): Promise<{ completed: boolean }>
  stop(options: { id: string }): Promise<void>
}

const plugin = registerPlugin<Speaker>('CopticSpeech')
export const hasDeviceSpeech = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CopticSpeech')
export async function speechLanguages() {
  if (!hasDeviceSpeech) return []
  try {
    return (await plugin.languages()).languages.filter((s) => /^[a-z]{2,3}$/.test(s))
  } catch {
    return []
  }
}

// Android does not provide pause on every speech engine. Stop immediately,
// then resume from the start of the interrupted phrase. Use separate IDs on
// each attempt so a late callback cannot stop a different reading.
export function deviceReader(language: string, speed: number, speaker: Speaker = plugin) {
  let current: string | undefined
  return {
    async play(text: string) {
      const id = crypto.randomUUID()
      current = id
      try {
        const { completed } = await speaker.speak({ id, language, text, speed })
        if (current !== id) return false
        if (!completed) throw Error('Device reading stopped.')
        return true
      } catch (err) {
        if (current !== id) return false
        throw err
      } finally {
        if (current === id) current = undefined
      }
    },
    stop() {
      const id = current
      current = undefined
      if (id) void speaker.stop({ id }).catch(() => {})
    },
  }
}
