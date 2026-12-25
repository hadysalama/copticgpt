import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openedLibrary } from '../web/src/mobileFiles.ts'

const offer = { id: 'first', name: 'test.e5pack', size: 32 }

test(
  'cancel releases a stalled provider before a late read or finish resolves',
  { timeout: 2000 },
  async () => {
    const stop = new AbortController()
    const finished: string[] = []
    let late!: (error: Error) => void
    const payload = { base64: Buffer.alloc(offer.size, 10).toString('base64') }
    const reader = {
      async read({ id }: { id: string }) {
        if (id === 'first')
          return new Promise<never>((_, reject) => {
            late = reject
          })
        return payload
      },
      async finish({ id }: { id: string }) {
        finished.push(id)
        if (id === 'first') await new Promise<void>(() => {})
      },
    }
    const first = openedLibrary(offer, stop.signal, () => assert.fail('Unexpected late progress'), reader)
    stop.abort()
    await assert.rejects(first, { name: 'AbortError' })
    assert.deepEqual(finished, ['first'])
    const next = openedLibrary({ ...offer, id: 'second' }, new AbortController().signal, () => {}, reader)
    late(Error('Provider disconnected.'))
    assert.equal((await next).size, offer.size)
    assert.deepEqual(finished, ['first', 'second'])
  },
)

test('cancel can also interrupt a blocked final release', { timeout: 2000 }, async () => {
  const stop = new AbortController()
  let released = 0
  const pending = openedLibrary(offer, stop.signal, () => {}, {
    async read() {
      return { base64: Buffer.alloc(offer.size).toString('base64') }
    },
    async finish() {
      released++
      queueMicrotask(() => stop.abort())
      await new Promise<void>(() => {})
    },
  })
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(released, 1)
})
