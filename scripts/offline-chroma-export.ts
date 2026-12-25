// Node 24.20+. Rebuild every source using the same chunking and grouping
// as ingestion. The only inputs are local documents and a verified receipt.
import { createHash } from 'node:crypto'
import { createWriteStream, existsSync } from 'node:fs'
import { mkdir, readFile, realpath, rename, stat, unlink } from 'node:fs/promises'
import { basename, isAbsolute, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { chunks, extract } from './documents.ts'
import { groupPassages, type StudyDocument } from './groups.ts'

type Group = { id: string; locations: string[] }
type Receipt = {
  sources: number
  remote: number
  passages: number
  missing: number
  unexpected: number
  entries: { title: string; groups: Group[] }[]
}

export function portableRecord(doc: StudyDocument, group: Group) {
  const locations: string[] = JSON.parse(doc.locations)
  if (doc._id !== group.id || JSON.stringify(group.locations) !== doc.locations ||
      locations.length !== doc.body.split('\n').length || !locations.every(l => /^(p\. |section )\d+$/.test(l))) {
    throw Error('Source group differs from the verified receipt')
  }
  return { title: doc.title, body: doc.body, locations, topics: doc.topics }
}

export async function exportLibrary(output: string, project = process.cwd()) {
  if (!isAbsolute(output)) throw Error('Expected an absolute private directory')
  const repo = await realpath(project)
  const local = resolve(repo, '.local')
  process.umask(0o077)
  await mkdir(output, { recursive: true, mode: 0o700 })
  const home = await realpath(output)
  const directory = await stat(home)
  if (home === repo || home.startsWith(repo + sep) || (directory.mode & 0o077) ||
      (process.getuid && process.getuid() !== directory.uid)) throw Error('Expected a private directory outside this repo')
  const dbFile = resolve(home, 'library.sqlite')
  const pack = resolve(home, 'library.jsonl.gz')
  if (existsSync(dbFile) || existsSync(pack)) throw Error('Use a fresh directory for a new snapshot')
  const receipt: Receipt = JSON.parse(await readFile(resolve(local, 'all.verified.json'), 'utf8'))
  const manifest: { title: string; path: string }[] = JSON.parse(await readFile(resolve(local, 'all.json'), 'utf8'))
  const files = new Map(manifest.map(({ title, path }) => [title, path]))
  if (receipt.missing !== 0 || receipt.unexpected !== 0 || !receipt.sources ||
      receipt.sources !== receipt.entries.length || receipt.sources !== files.size ||
      new Set(receipt.entries.map((e) => e.title)).size !== receipt.sources) throw Error('Incomplete receipt')

  const header = { format: 'epignosis-library-v1', titles: receipt.sources, records: receipt.remote,
    passages: receipt.passages }
  const fingerprint = createHash('sha256')
  const dbTmp = dbFile + '.' + process.pid
  const packTmp = pack + '.' + process.pid
  if (existsSync(dbTmp) || existsSync(packTmp)) throw Error('Previous export is incomplete')
  const db = new DatabaseSync(dbTmp)
  try {
    db.exec(`
      PRAGMA temp_store=MEMORY;
      BEGIN;
      CREATE TABLE docs(seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
        body TEXT NOT NULL, locations TEXT NOT NULL, topics TEXT NOT NULL);
      CREATE TABLE snapshot(format TEXT NOT NULL, titles INTEGER, records INTEGER, passages INTEGER, digest TEXT);
    `)
    const insert = db.prepare('INSERT INTO docs VALUES (?, ?, ?, ?, ?, ?)')
    async function* lines() {
      yield JSON.stringify(header) + '\n'
      let records = 0
      let passages = 0
      for (const entry of receipt.entries) {
        const path = files.get(entry.title)
        if (!path) throw Error('Incomplete source manifest')
        const file = resolve(local, path)
        const target = await realpath(file)
        if (!target.startsWith(repo + sep) || !file.endsWith('.txt') || !target.endsWith('.txt') ||
            /key|secret|credential|password|token|\.env/i.test(basename(target))) {
          throw Error('Expected a local study text')
        }
        const parts = chunks(entry.title, await extract(file))
        const groups = groupPassages(entry.title, parts)
        if (!groups.length || groups.length !== entry.groups.length) throw Error('Changed document')
        passages += parts.length
        for (const [i, doc] of groups.entries()) {
          const record = portableRecord(doc, entry.groups[i])
          fingerprint.update(doc._id + '\n')
          insert.run(++records, doc._id, doc.title, doc.body, doc.locations, doc.topics)
          yield JSON.stringify(record) + '\n'
        }
      }
      if (records !== header.records || passages !== header.passages) throw Error('Incomplete export')
    }
    await pipeline(lines(), createGzip({ level: 6 }), createWriteStream(packTmp, { flags: 'wx', mode: 0o600 }))
    db.prepare('INSERT INTO snapshot VALUES (?, ?, ?, ?, ?)').run(
      header.format, header.titles, header.records, header.passages, fingerprint.digest('hex'),
    )
    db.exec(`
      CREATE VIRTUAL TABLE search USING fts5(body, content='docs', content_rowid='seq',
        detail=none, columnsize=0, tokenize='unicode61 remove_diacritics 2');
      INSERT INTO search(search) VALUES ('rebuild');
      COMMIT;
    `)
    db.close()
    await rename(dbTmp, dbFile)
    await rename(packTmp, pack)
    return { ...header, sqliteBytes: (await stat(dbFile)).size, packBytes: (await stat(pack)).size }
  } finally {
    if (db.isOpen) db.close()
    for (const path of [dbTmp, packTmp]) await unlink(path).catch(() => undefined)
  }
}

if (import.meta.main) {
  try {
    const [output, ...extra] = process.argv.slice(2)
    if (!output || extra.length) throw Error('Expected a private directory')
    console.log(JSON.stringify(await exportLibrary(output)))
  } catch {
    console.error('Local export failed. Check the receipt, sources, free space and private output directory.')
    process.exitCode = 1
  }
}
