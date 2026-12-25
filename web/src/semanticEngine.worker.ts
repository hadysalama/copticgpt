import { normalizedMean, queryIds, semanticFiles, semanticRoot } from './semanticCore.ts'

const base = new URL(semanticRoot, self.location.origin).href
const allowed = new Set(semanticFiles.map((asset) => base + asset.path))
const localFetch = self.fetch.bind(self)
self.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), self.location.href).href
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
  if (!allowed.has(url) || method !== 'GET') return Promise.reject(Error('Unknown search model file.'))
  return localFetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: init?.signal,
  })
}

async function loadEngine() {
  const src = base + 'transformers.min.js'
  const tr = await import(/* @vite-ignore */ src)
  tr.env.allowRemoteModels = false
  tr.env.allowLocalModels = true
  tr.env.useBrowserCache = false
  tr.env.localModelPath = semanticRoot
  tr.env.backends.onnx.wasm.wasmPaths = base
  tr.env.backends.onnx.wasm.numThreads = 1
  tr.env.backends.onnx.wasm.proxy = false
  const model = 'multilingual-e5-small'
  const [tokenizer, encoder] = await Promise.all([
    tr.AutoTokenizer.from_pretrained(model, { local_files_only: true }),
    tr.AutoModel.from_pretrained(model, { local_files_only: true, device: 'wasm', dtype: 'q8' }),
  ])
  return async (text: string) => {
    const ids = queryIds(text, (query) => tokenizer.encode(query))
    const tensor = (values: BigInt64Array) => new tr.Tensor('int64', values, [1, ids.length])
    const output = await encoder({
      input_ids: tensor(BigInt64Array.from(ids, BigInt)),
      attention_mask: tensor(new BigInt64Array(ids.length).fill(1n)),
      token_type_ids: tensor(new BigInt64Array(ids.length)),
    })
    return normalizedMean(output.last_hidden_state.data, ids.length)
  }
}

let engine: ReturnType<typeof loadEngine> | undefined
self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    const encode = await (engine ??= loadEngine())
    const result = await encode(data)
    self.postMessage(result, { transfer: [result.buffer] })
  } catch {
    self.postMessage(null)
  }
}
