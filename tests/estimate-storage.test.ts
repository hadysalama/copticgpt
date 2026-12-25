import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estimateSizes, sampleLibrary, scriptGroup } from '../scripts/estimate-storage.ts'
import { chunks } from '../scripts/documents.ts'
import { groupPassages } from '../scripts/groups.ts'

test('storage samples distinguish Arabic, Latin, and neither', () => {
  assert.equal(scriptGroup('يا رب ارحم ٢٠٢٦'), 'arabic')
  assert.equal(scriptGroup('The first hour الساعة'), 'latin')
  assert.equal(scriptGroup('123!'), 'other')
})

test('size estimator projects counts and keeps text and IDs out of the report', () => {
  const title = 'private-title-fixture'
  const rows = groupPassages(
    title,
    chunks(title, ['Sample excerpt. '.repeat(1200), 'فصل تجريبي. '.repeat(900)]),
  )
  const report = estimateSizes(rows, 500)
  const { estimatedBytes: b } = report
  assert.equal(b.float32Vectors, 500 * 1024 * 4)
  assert.equal(b.hnswLevel0, b.float32Vectors + 500 * 140)
  assert.equal(report.sampleRecords, rows.length)
  assert.equal(b.portableGzipPlusVectors, b.float32Vectors + b.jsonGzip)
  assert.equal(b.chromaPlusLevel0, b.chromaSQLite + b.hnswLevel0)
  assert.ok(b.compactSQLiteGzip < b.compactSQLite)
  assert.ok(b.chromaSQLite > b.compactSQLite)
  const result = JSON.stringify(report)
  for (const privateData of [title, 'Sample excerpt', 'فصل', rows[0]._id])
    assert.ok(!result.includes(privateData))
})

test('rejects invalid sampling parameters before reading any manifest', async () => {
  await assert.rejects(sampleLibrary(1, 0))
  await assert.rejects(sampleLibrary(40, 40))
  await assert.rejects(sampleLibrary(40, -1))
  assert.throws(() => estimateSizes([], 10))
})
