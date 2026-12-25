// Node 24.20+. Rebuild every source using the same chunking and grouping
// as ingestion. Optional owner-only additions never change the remote receipt.
import { createHash } from 'node:crypto'
import { constants, createWriteStream, existsSync } from 'node:fs'
import { mkdir, open, readFile, realpath, rename, stat, unlink } from 'node:fs/promises'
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
  if (doc._id !== group.id || JSON.stringify(group.locations) !== doc.locations) {
    throw Error('Source group differs from the verified receipt')
  }
  return serialize(doc)
}
function serialize(doc: StudyDocument) {
  const locations: string[] = JSON.parse(doc.locations)
  if (locations.length !== doc.body.split('\n').length || !locations.every(l => /^(p\. |section )\d+$/.test(l))) {
    throw Error('Invalid passage locations')
  }
  return { title: doc.title, body: doc.body, locations, topics: doc.topics }
}

async function privateInput(path: string, maxBytes: number) {
  if (await realpath(path) !== path) throw Error('Linked local additions are not allowed')
  const handle = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.nlink !== 1 || info.size > maxBytes || (process.getuid && info.uid !== process.getuid()))
      throw Error('Expected a regular study file')
    return await handle.readFile()
  } finally {
    await handle.close()
  }
}

async function localAdditions(local: string, verified: Map<string, string>) {
  const manifest = await privateInput(resolve(local, 'offline-additions.json'), 512 * 1024)
  const rows = JSON.parse(manifest.toString('utf8'))
  if (!Array.isArray(rows) || !rows.length) throw Error('Empty offline additions')
  const titles = new Set(verified.keys())
  const hashes = new Set<string>()
  const documents: StudyDocument[] = []
  let passages = 0
  for (const row of rows) {
    const { title, path, sha256 } = row ?? {}
    if (typeof title !== 'string' || !title.trim() || title.trim() !== title || title.length > 450 ||
        /[\u0000-\u001f]/.test(title) || titles.has(title) ||
        typeof path !== 'string' || !/^offline-sources\/[a-z0-9][a-z0-9_-]*\.txt$/i.test(path) ||
        /key|secret|credential|password|token/i.test(path) ||
        typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256) || hashes.has(sha256))
      throw Error('Invalid or duplicate offline addition')
    const bytes = await privateInput(resolve(local, path), 64 * 1024 * 1024)
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('Changed offline addition')
    const parts = chunks(title, new TextDecoder('utf-8', { fatal: true }).decode(bytes).split('\f'))
    if (!parts.length) throw Error('Empty offline text')
    titles.add(title)
    hashes.add(sha256)
    passages += parts.length
    for (const doc of groupPassages(title, parts)) documents.push(doc)
  }
  return { documents, counts: { titles: rows.length, records: documents.length, passages } }
}

export async function exportLibrary(output: string, project = process.cwd(), includeLocal = false) {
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

  const additions = includeLocal ? await localAdditions(local, files) : undefined
  const header = { format: 'epignosis-library-v1', titles: receipt.sources + (additions?.counts.titles ?? 0),
    records: receipt.remote + (additions?.counts.records ?? 0), passages: receipt.passages + (additions?.counts.passages ?? 0) }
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
      if (records !== receipt.remote || passages !== receipt.passages) throw Error('Incomplete verified export')
      for (const doc of additions?.documents ?? []) {
        const record = serialize(doc)
        fingerprint.update(doc._id + '\n')
        insert.run(++records, doc._id, doc.title, doc.body, doc.locations, doc.topics)
        passages += record.locations.length
        yield JSON.stringify(record) + '\n'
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
    return { ...header, ...(additions ? { localOnly: additions.counts } : {}),
      sqliteBytes: (await stat(dbFile)).size, packBytes: (await stat(pack)).size }
  } finally {
    if (db.isOpen) db.close()
    for (const path of [dbTmp, packTmp]) await unlink(path).catch(() => undefined)
  }
}

if (import.meta.main) {
  try {
    const [output, ...extra] = process.argv.slice(2)
    if (!output || extra.length > 1 || (extra.length && extra[0] !== '--include-local')) throw Error('Expected a private directory')
    console.log(JSON.stringify(await exportLibrary(output, process.cwd(), extra.length === 1)))
  } catch {
    console.error('Local export failed. Check the receipt, sources, free space and private output directory.')
    process.exitCode = 1
  }
}
