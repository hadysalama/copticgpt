import speechAssets from './voiceAssets.json' with { type: 'json' }
import modelAssets from './semanticAssets.json' with { type: 'json' }
import { bundledRuntime } from './modelAssets.ts'

// Use the same runtime revision as speech. Store a dedicated copy so either
// feature can be installed or removed without affecting the other one.
export const semanticRoot = '/runtime/semantic-v1/'
export const semanticCache = 'coptic-semantic-v1'
export const semanticFiles = bundledRuntime
  ? modelAssets
  : [...speechAssets.filter((a) => a.pack === 'runtime'), ...modelAssets]
export const semanticBytes = semanticFiles.reduce((n, a) => n + a.size, 0)
export const dimensions = 384
export const tokenWindow = 128

// These operations mirror E5.encode(query=True) in scripts/offline-chroma.py.
export function queryIds(text: string, encode: (value: string) => number[]): number[] {
  const ids = encode('query: ' + text)
  if (!ids.length) throw Error('The search model did not recognize the question.')
  return ids.length > tokenWindow ? [...ids.slice(0, tokenWindow - 1), ids[ids.length - 1]] : ids
}

// The worker runs a single unpadded query, so every token participates in the mean.
export function normalizedMean(hidden: Float32Array, tokens: number): Float32Array {
  if (
    !Number.isInteger(tokens) ||
    tokens < 1 ||
    tokens > tokenWindow ||
    hidden.length !== tokens * dimensions
  )
    throw Error('Unexpected search model output.')
  const mean = new Float32Array(dimensions)
  for (let row = 0; row < tokens; row++) {
    for (let j = 0; j < dimensions; j++) mean[j] += hidden[row * dimensions + j]
  }
  for (let j = 0; j < dimensions; j++) mean[j] /= tokens
  const norm = Math.hypot(...mean)
  if (!Number.isFinite(norm) || !norm) throw Error('Invalid search model output.')
  for (let j = 0; j < dimensions; j++) mean[j] /= norm
  return mean
}
