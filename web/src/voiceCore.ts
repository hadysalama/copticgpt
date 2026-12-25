import assets from './voiceAssets.json' with { type: 'json' }
import { bundledRuntime } from './modelAssets.ts'

export const voiceRoot = '/runtime/voice-v1/'
export const voiceCache = 'coptic-voice-v1'
export type Pack = 'reading' | 'dictation' | 'piper'
export type Lang = 'auto' | 'en' | 'ar'
export type Part = (typeof assets)[number]
export const voiceFiles = assets.filter((a) => !bundledRuntime || !/\.(?:m?js|wasm)$/.test(a.path))
export const packFiles = (pack: Pack) =>
  voiceFiles.filter(
    (a) => a.pack === pack || a.pack === 'runtime' || (pack !== 'dictation' && a.pack === 'phonemizer'),
  )
export const downloadSize = (pack: Pack, shared: boolean, phonemizer = false) =>
  packFiles(pack).reduce(
    (sum, a) =>
      sum + ((shared && a.pack === 'runtime') || (phonemizer && a.pack === 'phonemizer') ? 0 : a.size),
    0,
  )
export const voicePacks = ['dictation', 'reading', 'piper'] as const

// Cue text for speech without making references, URLs or Markdown read as code.
export function speechText(text: string) {
  return text
    .replace(/\[([^\]]+?)\]\(https?:\/\/[^)]*\)/gi, '$1')
    .replace(/https?:\/\/[^\s]+/gi, '')
    .replace(/\[\d+(?:\s*[,–-]\s*\d+)*\]/g, '')
    .replace(/[*`#_]+/g, '')
    .replace(/\s+([.,!?؟،])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}
export function speechLanguage(text: string, preferred = '') {
  // Respect an explicit reply language within shared scripts. A short sample
  // avoids scanning a long research answer once for each writing system.
  const sample = speechText(text.slice(0, 1800)).replace(/[^\p{L}]/gu, '')
  const majority = (re: RegExp) => (sample.match(re)?.length ?? 0) > sample.length / 3
  if (majority(/\p{Script=Arabic}/gu)) return ['fa', 'ur', 'ps', 'sd'].includes(preferred) ? preferred : 'ar'
  if (majority(/\p{Script=Greek}/gu)) return 'el'
  if (majority(/\p{Script=Coptic}/gu)) return 'cop'
  if (majority(/\p{Script=Hebrew}/gu)) return preferred === 'yi' ? 'yi' : 'he'
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(sample)) return 'ja'
  if (majority(/\p{Script=Han}/gu)) return preferred === 'ja' ? 'ja' : 'zh'
  if (majority(/\p{Script=Hangul}/gu)) return 'ko'
  if (majority(/\p{Script=Cyrillic}/gu))
    return ['uk', 'bg', 'sr', 'mk', 'be', 'kk'].includes(preferred) ? preferred : 'ru'
  if (majority(/\p{Script=Devanagari}/gu)) return ['mr', 'ne', 'sa'].includes(preferred) ? preferred : 'hi'
  if (majority(/\p{Script=Ethiopic}/gu)) return preferred === 'ti' ? 'ti' : 'am'
  if (majority(/\p{Script=Armenian}/gu)) return 'hy'
  if (majority(/\p{Script=Syriac}/gu)) return 'syr'
  return /^[a-z]{2,3}$/i.test(preferred) &&
    !['ar', 'el', 'cop', 'he', 'ja', 'ko', 'zh', 'ru', 'hy', 'am', 'hi'].includes(preferred)
    ? preferred.toLowerCase()
    : 'en'
}

// Short, sentence-aware chunks allow playback as later segments are generated.
export function speechParts(text: string): string[] {
  const out: string[] = []
  for (const sentence of speechText(text).match(/[^.!?؟。！\n]+[.!?؟。！]*/gu) ?? []) {
    let body = sentence.trim()
    while (body.length) {
      const bound = out.length ? 135 : 62
      const cutoff = body.length <= bound ? body.length : body.lastIndexOf(' ', bound)
      const n = cutoff > 0 ? cutoff : bound
      out.push(body.slice(0, n))
      body = body.slice(n).trimStart()
    }
  }
  return out
}

export type SpeechInput =
  | { type: 'dictation'; samples: Float32Array; language: Lang }
  | { type: 'reading' | 'piper'; text: string; speed: number }
export type SpeechOutput =
  { type: 'dictation'; text: string } | { type: 'reading'; samples: Float32Array } | { type: 'error' }

// Mono PCM for Whisper. Weighted integration avoids dropping audio samples.
export function mono16k(channels: Float32Array[], rate: number) {
  if (!channels.length || !channels[0].length || rate <= 0) throw Error('No recording')
  const scale = rate / 16000
  const pcm = new Float32Array(Math.floor(channels[0].length / scale))
  let power = 0
  for (let i = 0; i < pcm.length; i++) {
    const start = i * scale
    const end = (i + 1) * scale
    let value = 0
    for (let j = Math.floor(start); j < end; j++) {
      const w = Math.min(j + 1, end) - Math.max(j, start)
      for (const channel of channels) value += (channel[j] ?? 0) * w
    }
    value /= scale * channels.length
    pcm[i] = value
    power += value * value
  }
  if (pcm.length < 4000 || power / pcm.length < 1e-7) throw Error('No speech detected')
  return pcm
}
