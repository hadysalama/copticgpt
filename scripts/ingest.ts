import { DatabaseSync } from 'node:sqlite'
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { homedir } from 'node:os'
import { loadCredentials } from '../epignosis/credentials.ts'
import { groupPassages, type StudyDocument } from './groups.ts'
import { chunks, extract } from './documents.ts'
import { writer } from './upload.ts'

const [manifest, flag, ...other] = process.argv.slice(2)
if (
  !manifest?.endsWith('.json') ||
  /key|secret|credential/i.test(basename(manifest)) ||
  other.length ||
  (flag && !['--upload', '--local', '--verify', '--resume'].includes(flag))
) {
  throw new Error('Usage: npm run ingest -- books.json [--local | --upload | --verify | --resume]')
}
const books: { path: string; title: string }[] = JSON.parse(await readFile(manifest, 'utf8'))
const titles = new Set<string>()
if (!Array.isArray(books) || !books.length) throw new Error('Specify at least one book')
for (const book of books) {
  if (
    !book?.title?.trim() ||
    book.title.length > 180 ||
    typeof book.path !== 'string' ||
    titles.has(book.title)
  ) {
    throw new Error('Each book needs a distinct title and file path.')
  }
  titles.add(book.title)
}
const write = flag === '--upload' || flag === '--resume'
const env: NodeJS.ProcessEnv | undefined =
  write || flag === '--verify' ? loadCredentials(process.env, true) : undefined
const db = env ? writer(env) : undefined
const documents: StudyDocument[] = []
const entries: { title: string; groups: { id: string; locations: string[] }[] }[] = []
await mkdir('.local', { recursive: true, mode: 0o700 })
const newFile = '.local/books-' + process.pid + '.sqlite'
const local = flag === '--local' ? new DatabaseSync(newFile) : undefined
local?.exec(
  'BEGIN; CREATE TABLE books (title TEXT PRIMARY KEY); CREATE VIRTUAL TABLE pages USING fts5(source UNINDEXED, text);',
)
const insert = local?.prepare('INSERT INTO pages (source,text) VALUES (?,?)')
let count = 0
for (const { path, title } of books) {
  const file = path.startsWith('~/') ? resolve(homedir(), path.slice(2)) : resolve(dirname(manifest), path)
  const pages = await extract(file)
  const records = chunks(title, pages)
  if (!records.length) throw new Error(title + ' has no readable text. Check whether it needs OCR.')
  count += records.length
  if (db) {
    const groups = groupPassages(title, records)
    documents.push(...groups)
    if (flag === '--verify')
      entries.push({
        title,
        groups: groups.map((d) => ({ id: d._id, locations: JSON.parse(d.locations) })),
      })
  } else
    console.log(title, {
      pages: pages.length,
      chunks: records.length,
      pagesWithoutText: pages.flatMap((p, i) => (p.trim() ? [] : [i + 1])),
    })
  if (local) {
    local.prepare('INSERT INTO books VALUES (?)').run(title)
    for (const record of records) insert!.run(record.source, record.text)
  }
}
if (local) {
  local.exec('COMMIT')
  local.close()
  await rename(newFile, '.local/books.sqlite')
}
console.log(count, 'passages from', books.length, 'sources')
if (db) {
  const ids = new Set(documents.map((d) => d._id))
  if (ids.size !== documents.length) throw new Error('Duplicate IDs')
  const bytes = documents.reduce((n, d) => n + Buffer.byteLength(JSON.stringify(d)) + 4096, 0)
  console.log({ documents: documents.length, approximateBytes: bytes })
  const remote =
    flag === '--upload'
      ? undefined
      : await db.list().catch((err) => {
          throw new Error(
            err.status
              ? 'Pinecone list error ' + err.status
              : 'Remote count and listed IDs disagree. Wait for indexing or check namespace access.',
          )
        })
  if (remote) {
    const missing = documents.filter((d) => !remote.has(d._id)).length
    const unexpected = remote.size - (documents.length - missing)
    console.log({ remote: remote.size, missing, unexpected })
    if (flag === '--verify' && (missing || unexpected)) process.exitCode = 2
    if (flag === '--verify' && !missing && !unexpected) {
      // Store only the identifiers and passage locations from a complete match.
      // The private catalog can then be rebuilt without re-reading texts or accessing Pinecone.
      const receipt = {
        index: env!.PINECONE_INDEX,
        namespace: env!.PINECONE_NAMESPACE,
        verifiedAt: new Date().toISOString(),
        sources: books.length,
        passages: count,
        remote: remote.size,
        missing,
        unexpected,
        entries,
      }
      const file = '.local/' + basename(manifest, '.json') + '.verified.json'
      const tmp = file + '.' + process.pid
      await writeFile(tmp, JSON.stringify(receipt), { mode: 0o600, flag: 'wx' })
      await rename(tmp, file)
    }
    if (write && unexpected)
      throw new Error('Target contains other records. Use a fresh versioned namespace.')
  }
  if (write) await db.upload(documents, remote)
}
if (!flag) console.log('Local preview only. No data sent.')
