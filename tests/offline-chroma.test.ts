import { test } from 'node:test'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { chunks } from '../scripts/documents.ts'
import { groupPassages } from '../scripts/groups.ts'
import { indexTokensV1, tokens } from '../epignosis/terms.ts'
import { exportLibrary } from '../scripts/offline-chroma-export.ts'

test('Persian digits match in queries without invalidating verified library-v1 topic strings', () => {
  assert.deepEqual(tokens('١٢٣ ۱۲۳'), ['123', '123'])
  assert.deepEqual(indexTokensV1('١٢٣ ۱۲۳'), ['123', '۱۲۳'])
  const [doc] = groupPassages('Example', chunks('Example', ['Prayer and study. ۱۲۳ ۱۲۳ ١٢٣']))
  assert.ok(doc.topics.includes('۱۲۳'))
})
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
  // Local-only books may augment a separate snapshot, never the hosted receipt.
  const additions = join(local, 'offline-additions.json')
  const directory = join(local, 'offline-sources')
  const enhanced = join(scratch, 'augmented')
  await mkdir(directory)
  const text = 'An extra study on prayer.\fملاحظات شخصية عن الصلاة.'
  const row = {title: 'Private notes', path: 'offline-sources/notes.txt', sha256: createHash('sha256').update(text).digest('hex')}
  await writeFile(join(directory, 'notes.txt'), text)
  await symlink(join(directory, 'notes.txt'), join(directory, 'link.txt'))
  for (const changed of [
    {...row, title},
    {...row, path: 'offline-sources/../sample.txt'},
    {...row, path: 'offline-sources/key.txt'},
    {...row, path: 'offline-sources/link.txt'},
    {...row, sha256: '0'.repeat(64)},
  ]) {
    await writeFile(additions, JSON.stringify([changed]))
    await assert.rejects(exportLibrary(enhanced, repo, true))
    assert.deepEqual(await readdir(enhanced), [])
  }
  await writeFile(additions, JSON.stringify([row, {...row, title:'Duplicate text'}]))
  await assert.rejects(exportLibrary(enhanced, repo, true))
  await writeFile(additions, JSON.stringify([row]))
  const normal = await exportLibrary(join(scratch, 'no-additions'), repo)
  assert.deepEqual(normal, result)
  const extra = await exportLibrary(enhanced, repo, true)
  assert.equal(extra.titles, 2)
  assert.deepEqual(extra.localOnly, {titles:1,records:1,passages:2})
  const extended = gunzipSync(await readFile(join(enhanced, 'library.jsonl.gz'))).toString('utf8').trim().split('\n')
  assert.deepEqual(extended.slice(1, -1), lines.slice(1))
  assert.equal(JSON.parse(extended.at(-1)!).title, row.title)
  assert.deepEqual(JSON.parse(await readFile(join(local, 'all.verified.json'), 'utf8')), receipt)
  await writeFile(file, pages.join('\f').replace('Early', 'Late'))
  const broken = join(scratch, 'changed')
  await assert.rejects(exportLibrary(broken, repo))
  await assert.rejects(exportLibrary(broken, repo, true))
  assert.deepEqual(await readdir(broken), [])
})
