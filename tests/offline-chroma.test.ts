import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { chunks } from '../scripts/documents.ts'
import { groupPassages } from '../scripts/groups.ts'
import { exportLibrary } from '../scripts/offline-chroma-export.ts'

test('private archive reproduces every verified group, title and location without record IDs', async (t) => {
  const scratch = await mkdtemp(join(tmpdir(), 'epignosis-test-'))
  t.after(() => rm(scratch, { recursive: true, force: true }))
  const repo = join(scratch, 'repo')
  const local = join(repo, '.local')
  const home = join(scratch, 'snapshot')
  await mkdir(local, { recursive: true })
  const pages = ['Early prayer before breakfast. '.repeat(240), 'السفر بالطائرة.']
  const title = 'Test collection'
  const passages = chunks(title, pages)
  const docs = groupPassages(title, passages)
  const groups = docs.map((d) => ({ id: d._id, locations: JSON.parse(d.locations) }))
  const receipt = {
    missing: 0, unexpected: 0, remote: docs.length, passages: passages.length, sources: 1,
    entries: [{ title, groups }],
  }
  const file = join(local, 'sample.txt')
  await writeFile(file, pages.join('\f'))
  await writeFile(join(local, 'all.json'), JSON.stringify([{ title, path: 'sample.txt' }]))
  await writeFile(join(local, 'all.verified.json'), JSON.stringify(receipt))
  await assert.rejects(exportLibrary(local, repo))
  const result = await exportLibrary(home, repo)
  assert.equal(result.records, groups.length)
  const bytes = await readFile(join(home, 'library.jsonl.gz'))
  const lines = gunzipSync(bytes).toString('utf8').trim().split('\n')
  const [header, ...records] = lines.map((line) => JSON.parse(line))
  assert.deepEqual(header, { format: 'epignosis-library-v1', titles: 1, records: docs.length, passages: passages.length })
  assert.deepEqual(records, docs.map(({ title, body, topics, locations }) => ({
    title, body, topics, locations: JSON.parse(locations),
  })))
  const db = new DatabaseSync(join(home, 'library.sqlite'), { readOnly: true })
  try {
    for (const q of ['breakfast', 'بالطائرة']) {
      const row = db.prepare('SELECT rowid FROM search WHERE search MATCH ?').get(q)
      assert.ok(row)
    }
  } finally {
    db.close()
  }
  await assert.rejects(exportLibrary(home, repo))
  await writeFile(file, pages.join('\f').replace('Early', 'Late'))
  const broken = join(scratch, 'changed')
  await assert.rejects(exportLibrary(broken, repo))
  assert.deepEqual(await readdir(broken), [])
})
