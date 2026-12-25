import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gemmaCatalog } from '../web/src/gemmaCatalog.ts'
import { offlineCatalog, offlineFamilies } from '../web/src/offlineCatalog.ts'

test('all Gemma 4 sizes and PocketPal selections have a compatible action or documented reference', () => {
  assert.equal(offlineCatalog[0].name, 'Qwen3 0.6B')
  assert.deepEqual(
    gemmaCatalog.map((m) => m.name),
    ['Gemma 4 E2B', 'Gemma 4 E4B', 'Gemma 4 12B', 'Gemma 4 26B A4B', 'Gemma 4 31B'],
  )
  for (const m of offlineFamilies) {
    assert(m.card.startsWith('https://'))
    assert(m.variants.length || m.references?.length)
    for (const file of m.variants) {
      const option = offlineCatalog.find((o) => o.hash === file.hash)
      assert.ok(option, file.file)
      assert(!file.gated && !file.vision && file.target !== 'native')
      assert.equal(!!option.lite, file.format === 'litertlm')
      assert.equal(
        file.url,
        'https://huggingface.co/' + file.repo + '/resolve/' + file.revision + '/' + file.file,
      )
    }
    for (const reference of m.references ?? []) {
      assert(!offlineCatalog.some((entry) => entry.hash === reference.hash))
    }
  }
  assert.equal(new Set(offlineCatalog.map((m) => m.hash)).size, offlineCatalog.length)
  for (const entry of offlineCatalog) {
    assert.match(entry.hash, /^[0-9a-f]{64}$/)
    assert.match(entry.revision, /^[0-9a-f]{40}$/)
    assert(entry.size > 0 && entry.size < 2 ** 32)
    assert(!entry.file.includes('..') && !entry.file.startsWith('/'))
    assert.match(entry.file, /\.(gguf|litertlm)$/i)
  }
  assert.equal(offlineCatalog.find((entry) => entry.name === 'Gemma 4 E2B-IT · Q3_K_S')?.size, 2445652064)
})
