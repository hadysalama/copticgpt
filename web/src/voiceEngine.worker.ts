import { voiceRoot, type SpeechInput, type SpeechOutput } from './voiceCore.ts'

// Only read installed assets. The service worker validates the executable
// files before serving them. Neither user text nor audio becomes a URL.
const base = new URL(voiceRoot, self.location.origin).href
const nativeFetch = self.fetch.bind(self)
self.fetch = (input, options) => {
  const request = new Request(
    new URL(input instanceof Request ? input.url : String(input), self.location.href),
    options,
  )
  if (!request.url.startsWith(base) || request.method !== 'GET' || new URL(request.url).search)
    return Promise.reject(Error('Unavailable voice asset'))
  return nativeFetch(request, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' })
}
async function transformers() {
  const src = base + 'transformers.min.js'
  const tr = await import(/* @vite-ignore */ src)
  tr.env.allowRemoteModels = false
  tr.env.allowLocalModels = true
  tr.env.useBrowserCache = false
  tr.env.localModelPath = voiceRoot
  tr.env.backends.onnx.wasm.wasmPaths = base
  tr.env.backends.onnx.wasm.numThreads = 1
  tr.env.backends.onnx.wasm.proxy = false
  return tr
}
const options = { device: 'wasm', dtype: 'q8', local_files_only: true }
async function initWhisper() {
  const tr = await transformers()
  return tr.pipeline('automatic-speech-recognition', 'whisper-tiny', options)
}
async function initKokoro() {
  const tr = await transformers()
  const modelId = 'Kokoro-82M-v1.0-ONNX'
  const source = base + 'phonemizer.js'
  const [model, tokenizer, style, { phonemize }] = await Promise.all([
    tr.StyleTextToSpeech2Model.from_pretrained(modelId, options),
    tr.AutoTokenizer.from_pretrained(modelId, options),
    fetch(base + modelId + '/voices/af_heart.bin')
      .then((r) => r.arrayBuffer())
      .then((data) => new Float32Array(data)),
    import(/* @vite-ignore */ source),
  ])
  return { model, tokenizer, style, phonemize, Tensor: tr.Tensor }
}
async function initPiper() {
  const src = base + 'ort.min.mjs'
  const source = base + 'phonemizer.js'
  const [ort, { phonemize }, config] = await Promise.all([
    import(/* @vite-ignore */ src),
    import(/* @vite-ignore */ source),
    fetch(base + 'kathleen.json').then((response) => response.json()),
  ])
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = base
  const model = await ort.InferenceSession.create(base + 'kathleen.onnx', {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'basic',
  })
  return { model, config, phonemize, Tensor: ort.Tensor }
}
let piper: ReturnType<typeof initPiper> | undefined
let whisper: ReturnType<typeof initWhisper> | undefined
let kokoro: ReturnType<typeof initKokoro> | undefined

async function respond(message: SpeechInput): Promise<SpeechOutput> {
  if (message.type === 'dictation') {
    const pipeline = await (whisper ??= initWhisper())
    const result = await pipeline(message.samples, {
      task: 'transcribe',
      ...(message.language === 'auto' ? {} : { language: message.language === 'ar' ? 'arabic' : 'english' }),
      chunk_length_s: 28,
      stride_length_s: 4,
    })
    return { type: 'dictation', text: String(result.text ?? '').trim() }
  }
  if (message.type === 'piper') {
    const { model, config, phonemize, Tensor } = await (piper ??= initPiper())
    const ipa = (await phonemize(message.text, config.espeak.voice)).join(' ')
    const map = config.phoneme_id_map
    const ids = [...map['^'], ...map['_']]
    for (const token of ipa) if (map[token]) ids.push(...map[token], ...map['_'])
    if (ids.length <= 2) return { type: 'reading', samples: new Float32Array() }
    ids.push(...map['$'])
    const { noise_scale, length_scale, noise_w } = config.inference
    const { output } = await model.run({
      input: new Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new Tensor('float32', Float32Array.of(noise_scale, length_scale / message.speed, noise_w), [3]),
    })
    return { type: 'reading', samples: new Float32Array(output.data) }
  }
  const { model, tokenizer, style, phonemize, Tensor } = await (kokoro ??= initKokoro())
  const ipa = (await phonemize(message.text, 'en-us')).join(' ').replace(/ɝ/g, 'ɜɹ').replace(/ɚ/g, 'əɹ')
  if (!ipa.trim()) return { type: 'reading', samples: new Float32Array() }
  const { input_ids } = tokenizer(ipa)
  const offset = 256 * Math.max(0, Math.min(509, input_ids.dims.at(-1) - 2))
  const result = await model({
    input_ids,
    style: new Tensor('float32', style.slice(offset, offset + 256), [1, 256]),
    speed: new Tensor('float32', new Float32Array([message.speed]), [1]),
  })
  return { type: 'reading', samples: new Float32Array(result.waveform.data) }
}
self.onmessage = async (event: MessageEvent<SpeechInput>) => {
  try {
    const result = await respond(event.data)
    self.postMessage(result, { transfer: result.type === 'reading' ? [result.samples.buffer] : [] })
  } catch {
    self.postMessage({ type: 'error' })
  }
}
