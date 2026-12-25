import { bundledRuntime, readModelFile } from './modelAssets.ts'
import { voiceRoot } from './voiceCore.ts'

// In both workers, model requests resolve only to files in the pinned manifest.
// There is no network fallback for a missing or partially installed model.
export function localModelWorker(
  name: string,
  root: string,
  files: { path: string; size: number; hash: string }[],
) {
  const local = self.fetch.bind(self)
  const base = new URL(root, self.location.href).href
  const runtime = bundledRuntime ? new URL(voiceRoot, self.location.href).href : base
  const wasm = runtime + 'ort-wasm-simd-threaded.jsep.wasm'
  const allowed = new Map(files.map((file) => [base + file.path, file]))
  self.fetch = (input, options) => {
    const request = input instanceof Request ? input : undefined
    const url = new URL(request?.url ?? String(input), self.location.href).href
    const file = allowed.get(url)
    if ((options?.method ?? request?.method ?? 'GET') !== 'GET' || (!file && url !== wasm))
      return Promise.reject(Error('Unknown model file.'))
    if (bundledRuntime && file) return readModelFile(name, file)
    return local(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: options?.signal ?? request?.signal,
    })
  }
  // Use a .js suffix for JavaScript modules inside the app. Some iOS
  // versions return a generic MIME type for .mjs assets on custom schemes.
  const wasmPaths = bundledRuntime ? { wasm, mjs: runtime + 'ort-wasm-simd-threaded.jsep.js' } : runtime
  return { base, runtime, wasmPaths }
}
