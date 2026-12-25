import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { encodeQuestion, semanticReady, removeSemantic, releaseSemantic } from '../web/src/semantic.ts'
import {
  dimensions,
  normalizedMean,
  queryIds,
  semanticBytes,
  semanticCache,
  semanticFiles,
  semanticRoot,
  tokenWindow,
} from '../web/src/semanticCore.ts'

test('E5 downloads match the Python exporter and use independent runtime paths', () => {
  const exporter = readFileSync('scripts/offline-chroma.py', 'utf8')
  assert(exporter.includes('DIM = ' + dimensions))
  assert(exporter.includes('WINDOW = ' + tokenWindow))
  assert.equal(new Set(semanticFiles.map((a) => a.path)).size, semanticFiles.length)
  assert.equal(semanticCache, 'coptic-semantic-v1')
  assert.equal(semanticRoot, '/runtime/semantic-v1/')
  for (const file of semanticFiles) {
    const url = new URL(file.url)
    assert.equal(url.protocol, 'https:')
    assert.match(file.hash, /^[a-f0-9]{64}$/)
    assert(!file.path.includes('..'))
    if (url.hostname === 'huggingface.co') {
      const revision = url.pathname.match(/^\/Xenova\/multilingual-e5-small\/resolve\/([0-9a-f]{40})\//)?.[1]
      assert(revision && exporter.includes(revision))
      if (file.path.endsWith('.onnx') || file.path.endsWith('/tokenizer.json'))
        assert(exporter.includes(file.hash))
    } else {
      assert.equal(url.hostname, 'cdn.jsdelivr.net')
      assert.match(url.pathname, /\/transformers@\d+\.\d+\.\d+\//)
    }
  }
  assert.equal(Math.ceil(semanticBytes / 1e6), 158)
})

test('Query prefix and 128-token limit preserve the final special token', () => {
  const ids = Array.from({ length: 280 }, (_, i) => i)
  const result = queryIds('الصلاة', (text) => {
    assert.equal(text, 'query: الصلاة')
    return ids
  })
  assert.deepEqual(result, [...ids.slice(0, 127), 279])
  assert.deepEqual(
    queryIds('Prayer', () => [0, 44, 2]),
    [0, 44, 2],
  )
  assert.throws(() => queryIds('Missing', () => []))
})

test('Mean pooling returns a finite 384-dimensional unit vector and rejects bad output', () => {
  const hidden = new Float32Array(2 * dimensions)
  hidden[0] = 3
  hidden[dimensions + 1] = 4
  const result = normalizedMean(hidden, 2)
  assert.equal(result.length, 384)
  assert(Math.abs(result[0] - 0.6) < 1e-6 && Math.abs(result[1] - 0.8) < 1e-6)
  assert(Math.abs(Math.hypot(...result) - 1) < 1e-6)
  assert.throws(() => normalizedMean(new Float32Array(384), 1))
  assert.throws(() => normalizedMean(hidden, 1))
  hidden[0] = NaN
  assert.throws(() => normalizedMean(hidden, 2))
})

test('Readiness is local, canceled requests release the worker and deletion touches only search', async (t) => {
  const mock = (object: object, key: string, value: unknown) => {
    const before = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, { configurable: true, value })
    t.after(() => {
      if (before) Object.defineProperty(object, key, before)
      else Reflect.deleteProperty(object, key)
    })
  }
  const deleted: string[] = []
  let installed = false
  const requests: string[] = []
  mock(globalThis, 'fetch', async () => {
    requests.push('unexpected')
    throw Error('Blocked network')
  })
  mock(globalThis, 'caches', {
    has: async (cache: string) => installed && cache === semanticCache,
    open: async (cache: string) => {
      assert.equal(cache, semanticCache)
      return {
        match: async (path: string) => {
          const asset = semanticFiles.find((file) => semanticRoot + file.path === path)
          if (!asset) return
          return new Response(null, {
            headers: { 'Content-Length': String(asset.size), 'X-Coptic-Hash': asset.hash },
          })
        },
      }
    },
    delete: async (cache: string) => {
      deleted.push(cache)
      installed = false
    },
  })
  mock(navigator, 'serviceWorker', { controller: {} })
  assert.equal(await semanticReady(), false)
  await assert.rejects(encodeQuestion('example'), /Download/)
  await assert.rejects(encodeQuestion(' '), /question/)
  installed = true
  assert.equal(await semanticReady(), true)
  const stopped: string[] = []
  const calls: string[] = []
  let ready!: () => void
  const running = new Promise<void>((r) => (ready = r))
  class WorkerFixture {
    onmessage?: (event: { data: Float32Array }) => void
    postMessage(text: string) {
      calls.push(text)
      if (text === 'first') ready()
      else queueMicrotask(() => this.onmessage?.({ data: new Float32Array(384).fill(0.01) }))
    }
    terminate() {
      stopped.push('stopped')
    }
  }
  mock(globalThis, 'Worker', WorkerFixture)
  t.after(releaseSemantic)
  const canceled = new AbortController()
  const first = encodeQuestion('first', canceled.signal)
  await running
  const next = encodeQuestion('next')
  canceled.abort()
  await assert.rejects(first, { name: 'AbortError' })
  assert.equal((await next).length, 384)
  assert.deepEqual(calls, ['first', 'next'])
  await removeSemantic()
  assert.equal(stopped.length, 2)
  assert.deepEqual(deleted, [semanticCache])
  assert.equal(await semanticReady(), false)
  assert.deepEqual(requests, [])
})
