// Run with Node 24.20+ from the repository root. Only aggregate sizes leave this process.
// node scripts/estimate-storage.ts [sample stride] [offset]
import { readFile, realpath } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gzipSync } from 'node:zlib'
import { chunks, extract } from './documents.ts'
import { groupPassages, type StudyDocument } from './groups.ts'

type Receipt = {
  sources: number
  remote: number
  passages: number
  missing: number
  unexpected: number
  entries: { title: string; groups: { id: string }[] }[]
}

export function scriptGroup(body: string) {
  const arabic = body.match(/\p{Script=Arabic}/gu)?.length ?? 0
  const latin = body.match(/\p{Script=Latin}/gu)?.length ?? 0
  if (arabic > latin) return 'arabic'
  return latin > 0 ? 'latin' : 'other'
}

// Systematic proportional sample within each script. Preserve document order for compression.
export async function sampleLibrary(stride = 40, offset = 17) {
  if (!Number.isInteger(stride) || stride < 25 || !Number.isInteger(offset) || offset < 0 || offset >= stride)
    throw new Error('Invalid stride or offset')
  const root = await realpath('.local')
  const project = await realpath('.')
  const files: { title: string; path: string }[] = JSON.parse(
    await readFile(resolve(root, 'all.json'), 'utf8'),
  )
  const receipt: Receipt = JSON.parse(await readFile(resolve(root, 'all.verified.json'), 'utf8'))
  const sources = new Map(files.map((file) => [file.title, file.path]))
  const population = { arabic: 0, latin: 0, other: 0 }
  const sample = { ...population }
  const rows: StudyDocument[] = []
  let passages = 0
  let bodyBytes = 0
  let sampledTitles = 0
  if (receipt.missing || receipt.unexpected || receipt.sources !== receipt.entries.length)
    throw new Error('Incomplete receipt')
  for (const entry of receipt.entries) {
    const path = sources.get(entry.title)
    if (!path) throw new Error('Incomplete source list')
    const file = resolve(root, path)
    const target = await realpath(file)
    if (!target.startsWith(project + sep) || !target.endsWith('.txt') || !file.endsWith('.txt'))
      throw new Error('Expected a local text document')
    const parts = chunks(entry.title, await extract(file))
    if (Math.ceil(parts.length / 5) !== entry.groups.length) throw new Error('Changed source')
    passages += parts.length
    const before = rows.length
    for (const [index, expected] of entry.groups.entries()) {
      const part = parts.slice(index * 5, index * 5 + 5)
      const body = part.map((p) => p.text).join('\n')
      bodyBytes += Buffer.byteLength(body)
      const group = scriptGroup(body)
      if (population[group]++ % stride !== offset) continue
      const [doc] = groupPassages(entry.title, part)
      if (doc._id !== expected.id) throw new Error('Changed sample')
      rows.push(doc)
      sample[group]++
    }
    if (rows.length > before) sampledTitles++
  }
  const records = Object.values(population).reduce((a, b) => a + b, 0)
  if (passages !== receipt.passages || records !== receipt.remote || !rows.length)
    throw new Error('Invalid totals')
  return {
    ...estimateSizes(rows, records),
    counts: {
      titles: receipt.sources,
      sampledTitles,
      records,
      passages,
      bodyBytes,
      population,
      sample,
      stride,
      offset,
    },
  }
}

// Reproduce the document-related subset of chroma-core/chroma rust/sqlite/migrations/metadb
// 00001 through 00006 and rust/segment/src/sqlite_metadata.rs. Vectors, WAL and system tables
// are excluded. The compact comparison stores each body once and indexes word presence.
function measureSQLite(rows: StudyDocument[], chroma: boolean) {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('PRAGMA temp_store=MEMORY; PRAGMA page_size=4096; BEGIN;')
    if (chroma) {
      db.exec(`
        CREATE TABLE embeddings(id INTEGER PRIMARY KEY, segment_id TEXT, embedding_id TEXT,
          seq_id INTEGER, created_at TIMESTAMP DEFAULT '2026-01-01 00:00:00', UNIQUE(segment_id,embedding_id));
        CREATE TABLE embedding_metadata(id INTEGER,key TEXT,string_value TEXT,int_value INTEGER,
          float_value REAL,bool_value INTEGER,PRIMARY KEY(id,key));
        CREATE INDEX strings ON embedding_metadata(key,string_value) WHERE string_value IS NOT NULL;
        CREATE VIRTUAL TABLE search USING fts5(string_value,tokenize='trigram');
      `)
      const record = db.prepare('INSERT INTO embeddings (id,segment_id,embedding_id,seq_id) VALUES (?,?,?,?)')
      const metadata = db.prepare('INSERT INTO embedding_metadata (id,key,string_value) VALUES (?,?,?)')
      const fts = db.prepare('INSERT INTO search (rowid,string_value) VALUES (?,?)')
      rows.forEach(({ _id, body, title, locations, topics }, i) => {
        record.run(i + 1, '0'.repeat(36), _id, i + 1)
        for (const [key, value] of Object.entries({ title, locations, topics, 'chroma:document': body }))
          metadata.run(i + 1, key, value)
        fts.run(i + 1, body)
      })
    } else {
      db.exec(`
        CREATE TABLE docs(id INTEGER PRIMARY KEY,group_id TEXT,title TEXT,locations TEXT,body TEXT);
        CREATE VIRTUAL TABLE search USING fts5(body,content='docs',content_rowid='id',detail=none,columnsize=0);
      `)
      const insert = db.prepare('INSERT INTO docs (group_id,title,locations,body) VALUES (?,?,?,?)')
      for (const row of rows) insert.run(row._id, row.title, row.locations, row.body)
      db.exec("INSERT INTO search(search) VALUES ('rebuild')")
    }
    db.exec("INSERT INTO search(search) VALUES ('optimize'); COMMIT; VACUUM;")
    const bytes = db.serialize()
    return { bytes: bytes.byteLength, gzipBytes: gzipSync(bytes).length }
  } finally {
    db.close()
  }
}

export function estimateSizes(rows: StudyDocument[], records: number) {
  if (!rows.length || !Number.isSafeInteger(records) || records < rows.length)
    throw new Error('Invalid sample')
  const scale = (bytes: number) => Math.round((bytes * records) / rows.length)
  const chroma = measureSQLite(rows, true)
  const compact = measureSQLite(rows, false)
  const json = Buffer.from(rows.map((row) => JSON.stringify(row)).join('\n'))
  const jsonGzip = scale(gzipSync(json).length)
  const vectors = records * 1024 * 4
  // Approximate occupied level 0, M=16, two M links, one count and an eight-byte label.
  // This excludes spare capacity, higher levels, ID maps, WAL, models and update space.
  const hnswLevel0 = vectors + records * (16 * 2 * 4 + 4 + 8)
  return {
    sampleRecords: rows.length,
    estimatedBytes: {
      float32Vectors: vectors,
      hnswLevel0,
      json: scale(json.length),
      jsonGzip,
      chromaSQLite: scale(chroma.bytes),
      chromaSQLiteGzip: scale(chroma.gzipBytes),
      compactSQLite: scale(compact.bytes),
      compactSQLiteGzip: scale(compact.gzipBytes),
      portableGzipPlusVectors: jsonGzip + vectors,
      gzipSQLitePlusRawLevel0: scale(chroma.gzipBytes) + hnswLevel0,
      chromaPlusLevel0: scale(chroma.bytes) + hnswLevel0,
    },
  }
}

if (import.meta.main) {
  try {
    const stride = Number(process.argv[2] ?? 40)
    const offset = Number(process.argv[3] ?? 17)
    console.log(JSON.stringify(await sampleLibrary(stride, offset), null, 2))
  } catch {
    // Avoid logging document names, paths or text on any failure.
    console.error(
      'Cannot measure library. Check Node version, sample parameters, local manifest and verification receipt.',
    )
    process.exitCode = 1
  }
}
