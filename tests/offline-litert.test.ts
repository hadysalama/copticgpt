import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspectLiteModel, liteFailure, LiteIssue } from '../web/src/liteModel.ts'

function liteFile(tags: string, size = 4096, end = 512) {
  const header = new Uint8Array(1024)
  const view = new DataView(header.buffer)
  header.set(new TextEncoder().encode('LITERTLM'))
  view.setUint32(8, 1, true)
  view.setBigUint64(24, BigInt(end), true)
  header.set(new TextEncoder().encode(tags), 48)
  return {
    size,
    slice(start: number, last: number) {
      assert.equal(start, 0)
      assert(last <= 16384)
      return new Blob([header])
    },
  } as Blob
}

test('Gallery Gemma 4 native imports are identified before loading weights, even if renamed', async () => {
  for (const [name, size] of [
    ['E4B', 3486040064],
    ['E2B', 2481831936],
  ] as const) {
    const file = liteFile('tf_lite_prefill_decode\x00tf_lite_mtp_drafter', size)
    for (const filename of [
      'phone.litertlm',
      'gemma-4-' + name + '-it.litertlm',
      'gemma-4-' + name + '-it-gpu.litertlm',
    ]) {
      const review = await inspectLiteModel(file, filename)
      assert.equal(review.family, name)
      assert.match(review.issue!, /native Gemma/)
      assert.match(review.issue!, /GGUF/)
    }
  }
})

test('the LiteRT web decoder is identified by content even if named like a native model', async () => {
  const file = liteFile('gpu_artisan\x00tf_lite_artisan_text_decoder', 3357796980)
  assert.deepEqual(await inspectLiteModel(file, 'gemma-4-E4B-it.litertlm'), { family: 'E4B', backend: 'gpu' })
  assert((await inspectLiteModel(liteFile('tf_lite_aux\x00tf_lite_prefill_decode'))).issue)
  for (const invalid of [
    new Blob(['short']),
    new Blob([new Uint8Array(1024)]),
    liteFile('', 1024, 1025),
    liteFile('', 2 ** 32),
  ]) {
    assert((await inspectLiteModel(invalid)).issue)
  }
})

test('runtime errors provide specific recovery without including user files or exception text', () => {
  assert.equal(liteFailure(new LiteIssue('Reopen the app.')), 'Reopen the app.')
  assert.match(liteFailure(new Error('WebGPU device lost')), /graphics/)
  assert.match(liteFailure(new Error('Out of memory')), /working memory/)
  assert.doesNotMatch(liteFailure(new Error('sensitive-file.litertlm')), /sensitive-file/)
})
