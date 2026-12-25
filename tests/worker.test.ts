import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const worker = readFileSync(new URL('../scripts/worker.js', import.meta.url), 'utf8')
const origin = 'https://copticgpt.test'
const previous = 'coptic-0000000000000001'
const incomplete = 'coptic-0000000000000002'
const current = 'coptic-0000000000000003'
const shell = '/index.html'
const entry = '/assets/current.js'
const oldChunk = '/assets/previous-importer.js'

function fixture(failure?: 'add' | 'put', windows = 1) {
  const entries = new Map([
    [
      previous,
      new Map([
        [shell, 'previous page'],
        [oldChunk, 'previous code'],
      ]),
    ],
    ['coptic-voice-v1', new Map([['/voice', 'voice']])],
    ['coptic-semantic-v1', new Map([['/model', 'model']])],
  ])
  const handlers = new Map<string, (event: object) => void>()
  const calls: string[] = []
  runInNewContext(worker, {
    URL,
    Request,
    Response,
    entry,
    assets: [shell, entry],
    cacheId: current,
    self: {
      location: { origin },
      addEventListener: (name: string, fn: (event: object) => void) => handlers.set(name, fn),
      skipWaiting: () => calls.push('skipWaiting'),
      clients: { matchAll: () => Array(windows), claim: () => calls.push('claim') },
    },
    caches: {
      keys: () => [...entries.keys()],
      delete: async (id: string) => entries.delete(id),
      match: (key: string, { cacheName }: { cacheName: string }) => entries.get(cacheName)?.get(key),
      open: async (id: string) => {
        const data = entries.get(id) ?? new Map<string, string>()
        entries.set(id, data)
        return {
          match: (key: string) => data.get(key),
          addAll: (requests: Request[]) => {
            if (failure === 'add') throw Error('Failed to download')
            for (const req of requests) data.set(new URL(req.url).pathname, 'new code')
          },
          put: (key: string) => {
            if (failure === 'put') throw Error('Quota exceeded')
            data.set(key, 'new page')
          },
        }
      },
    },
    fetch: async (request: Request | URL) => {
      if (!(request instanceof URL) || request.href !== origin + '/') throw Error('Offline')
      return {
        ok: true,
        url: request.href,
        headers: new Headers({ 'content-type': 'text/html' }),
        clone: () => ({ text: () => entry }),
      }
    },
  })
  const dispatch = (name: string, path = '/') => {
    let result: Promise<unknown> | undefined
    const accept = (task: Promise<unknown>) => {
      result = task
    }
    handlers.get(name)!({ request: new Request(origin + path), waitUntil: accept, respondWith: accept })
    assert(result)
    return result
  }
  return { entries, calls, dispatch }
}

test('failed PWA downloads and storage errors discard only an incomplete new cache', async () => {
  for (const failure of ['add', 'put'] as const) {
    const { dispatch, entries, calls } = fixture(failure)
    await assert.rejects(dispatch('install'), /Failed to download|Quota exceeded/)
    assert(!entries.has(current))
    assert.equal(entries.get(previous)?.get(shell), 'previous page')
    entries.set(current, new Map([[shell, 'working release']]))
    await assert.rejects(dispatch('install'))
    assert.equal(entries.get(current)?.get(shell), 'working release')
    assert.deepEqual(calls, [])
  }
})

test('a killed PWA install cannot displace a running tab’s offline chunks', async () => {
  const { dispatch, entries, calls } = fixture()
  entries.set(incomplete, new Map([['/half-loaded', 'partial']]))
  await dispatch('install')
  await dispatch('activate')
  assert.deepEqual(calls, ['skipWaiting', 'claim'])
  assert(!entries.has(incomplete))
  assert.equal(await dispatch('fetch', oldChunk), 'previous code')
  assert.equal(await dispatch('fetch', entry), 'new code')
  assert.equal(await dispatch('fetch'), 'new page')
  assert(entries.has('coptic-voice-v1') && entries.has('coptic-semantic-v1'))
})

test('activation with no open tabs drops all obsolete app releases but keeps independent downloads', async () => {
  const { dispatch, entries } = fixture(undefined, 0)
  entries.set(incomplete, new Map())
  await dispatch('install')
  await dispatch('activate')
  assert.deepEqual([...entries.keys()], ['coptic-voice-v1', 'coptic-semantic-v1', current])
})
