import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import {
  downloadSize,
  mono16k,
  packFiles,
  speechLanguage,
  speechParts,
  speechText,
  voicePacks,
  voiceRoot,
} from '../web/src/voiceCore.ts'
import assets from '../web/src/voiceAssets.json' with { type: 'json' }

test('Speech packs share one runtime and pin every browser resource', () => {
  const paths = new Set<string>()
  for (const part of assets) {
    assert.match(part.hash, /^[a-f0-9]{64}$/)
    assert(part.size > 0)
    assert(!paths.has(part.path))
    assert(!part.path.includes('..'))
    paths.add(part.path)
    if (part.url.startsWith(voiceRoot)) {
      assert.equal(part.url, voiceRoot + 'phonemizer.js?install=1')
      const bytes = readFileSync('node_modules/phonemizer/dist/phonemizer.js')
      assert.equal(part.size, bytes.length)
      assert.equal(part.hash, createHash('sha256').update(bytes).digest('hex'))
    } else {
      const url = new URL(part.url)
      assert.equal(url.protocol, 'https:')
      assert(['cdn.jsdelivr.net', 'huggingface.co'].includes(url.hostname))
      if (url.hostname === 'huggingface.co') assert.match(url.pathname, /\/resolve\/[a-f0-9]{40}\//)
      else assert.match(url.pathname, /@\d+\.\d+\.\d+/)
    }
  }
  for (const pack of voicePacks) {
    assert(packFiles(pack).some((a) => a.path.endsWith('.onnx')))
    assert(packFiles(pack).some((a) => a.path.endsWith('.wasm')))
    assert.equal(
      downloadSize(pack, false) - downloadSize(pack, true),
      assets.filter((a) => a.pack === 'runtime').reduce((sum, a) => sum + a.size, 0),
    )
  }
  assert(packFiles('dictation').every((a) => !a.path.includes('Kokoro')))
  assert(packFiles('dictation').some((a) => a.path.startsWith('whisper-tiny/')))
})

test('Voice selection follows the answer script and language preference', () => {
  assert.equal(speechLanguage('الصلاة الربانية [1]', 'en'), 'ar')
  assert.equal(speechLanguage('Ⲡⲉⲛⲓⲱⲧ ⲉⲧ ϧⲉⲛ ⲛⲓⲫⲏⲟⲩⲓ'), 'cop')
  assert.equal(speechLanguage('Κύριε ἐλέησον'), 'el')
  assert.equal(speechLanguage('La paix soit avec vous', 'fr'), 'fr')
  assert.equal(speechLanguage('Peace be with you.'), 'en')
  assert.equal(speechLanguage('سلام بر شما', 'fa'), 'fa')
  assert.equal(speechLanguage('Мир вам', 'uk'), 'uk')
  assert.equal(speechLanguage('平和がありますように'), 'ja')
  assert.equal(speechLanguage('السلام [1] https://example.com/long-address'), 'ar')
})
test('Speech omits links and citations, with bounded chunks for progressive playback', () => {
  assert.equal(
    speechText('**Peace** [to you](https://example.org/page) [1, 3]. https://example.org/'),
    'Peace to you.',
  )
  const message = 'Peace be with you. ' + 'A long answer to read aloud '.repeat(170).trim() + '؟'
  const chunks = speechParts(message)
  assert.equal(chunks[0], 'Peace be with you.')
  assert(chunks.every((chunk) => chunk.length <= 135))
  assert.equal(chunks.join(' '), message)
  assert.deepEqual(speechParts('[12] https://example.org'), [])
})
test('Whisper input is mono 16 kHz and silent or short recordings are rejected', () => {
  for (const rate of [16000, 44100, 48000]) {
    const samples = mono16k([new Float32Array(rate).fill(0.2), new Float32Array(rate).fill(0.6)], rate)
    assert.equal(samples.length, 16000)
    assert(samples.every((n) => Math.abs(n - 0.4) < 1e-6))
  }
  assert.throws(() => mono16k([new Float32Array(16000)], 16000))
  assert.throws(() => mono16k([new Float32Array(1000).fill(1)], 16000))
})

test('Speech setup refuses insufficient storage and corrupt files, supports cancellation and reuses valid parts', async (t) => {
  const { installSpeech, getVoiceStatus, cancelVoiceDownload, clearSpeech } =
    await import('../web/src/voiceStorage.ts')
  const original = globalThis.fetch
  const files = new Map<string, Response>()
  let quota = 1000
  const requests: string[] = []
  const replace = (object: object, key: string, value: unknown) => {
    const previous = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(object, key, previous)
      else Reflect.deleteProperty(object, key)
    })
  }
  replace(globalThis, 'caches', {
    has: async () => true,
    open: async () => ({
      match: async (path: string) => files.get(path),
      put: async (path: string, res: Response) => files.set(path, res),
    }),
    delete: async () => files.clear(),
  })
  replace(navigator, 'serviceWorker', { controller: {} })
  replace(navigator, 'storage', { estimate: async () => ({ usage: 0, quota }) })
  t.after(() => {
    globalThis.fetch = original
  })
  const first = packFiles('dictation')[0]
  globalThis.fetch = async (url) => {
    requests.push(String(url))
    return new Response(new Uint8Array(first.size))
  }
  await installSpeech('dictation')
  assert.equal(requests.length, 0)
  assert.match(getVoiceStatus().notice ?? '', /storage/)
  quota = 1e9
  await installSpeech('dictation')
  assert.equal(files.size, 0)
  assert.equal(requests[0], first.url)
  assert.match(getVoiceStatus().notice ?? '', /did not match/)
  assert.equal(getVoiceStatus().dictation, false)
  files.set(
    voiceRoot + first.path,
    new Response(null, { headers: { 'X-Coptic-Hash': first.hash, 'Content-Length': String(first.size) } }),
  )
  globalThis.fetch = async (url, opts) => {
    requests.push(String(url))
    assert.equal(opts?.credentials, 'omit')
    assert.equal(opts?.referrerPolicy, 'no-referrer')
    cancelVoiceDownload()
    throw new DOMException('Canceled', 'AbortError')
  }
  await installSpeech('dictation')
  assert.equal(requests.at(-1), packFiles('dictation')[1].url)
  assert.match(getVoiceStatus().notice ?? '', /canceled/)
  assert.equal(getVoiceStatus().download, undefined)
  assert.equal(getVoiceStatus().hasFiles, true)
  await clearSpeech()
  assert.equal(getVoiceStatus().hasFiles, false)
  assert.equal(files.size, 0)
})
