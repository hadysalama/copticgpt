// One worker per action. Only selected local files and IndexedDB enter here.
// Store each import under a new id and swap the pointer after full verification.
import { deflateSync, inflateSync } from 'fflate'
import { modernNotes } from './commentary.ts'
import { editionTitles } from './commentaryPages.ts'
import { fatherEdition } from './fatherEditions.ts'
import {
  type LibraryInfo,
  type LibraryRow,
  type Match,
  bestPassage,
  chunkRecords,
  keywordScores,
  linesInArchive,
  LocalIndex,
  openArchive,
  PackError,
  partKey,
  preferPhrase,
  problem,
  queryWords,
  rankRecords,
  readCounts,
  readRow,
  segmentRecords,
  vectorScores,
  wordShard,
} from './libraryIndex.ts'

export type BookAction =
  | { op: 'info' | 'remove' }
  | { op: 'install'; file: File }
  | { op: 'search'; id: string; query: string; vector?: Float32Array }
  | { op: 'pages'; id: string; refs: Omit<Match, 'passage'>[] }
export type BookAnswer = { info?: LibraryInfo; matches?: Match[]; progress?: number; error?: string }

const send = (message: BookAnswer) => self.postMessage(message)
const dbName = 'epignosis-private-books-v1'
const store = 'library'
const meta = 'current'
const canceled = new AbortController()
const signal = canceled.signal
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(store)
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(new PackError('Close other tabs using this app and try again.'))
  })
}
function transact(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  apply: (s: IDBObjectStore) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode)
    tx.onabort = () => reject(tx.error)
    tx.oncomplete = () => resolve()
    try {
      apply(tx.objectStore(store))
    } catch (e) {
      tx.abort()
      reject(e)
    }
  })
}
async function readParts<T>(db: IDBDatabase, keys: IDBValidKey[]): Promise<T[]> {
  const parts: T[] = []
  await transact(db, 'readonly', (s) => {
    keys.forEach((key, n) => {
      const request = s.get(key)
      request.onsuccess = () => {
        parts[n] = request.result as T
      }
    })
  })
  return parts
}
async function current(db: IDBDatabase) {
  return (await readParts<LibraryInfo | undefined>(db, [meta]))[0]
}
const range = (id: string) => IDBKeyRange.bound([id], [id, []])
const vectorPart = 384 * 2048
type Block = { kind: string; key: string | number; bytes: Uint8Array | Uint32Array | Int8Array }
async function stage(db: IDBDatabase, file: File, id: string): Promise<LibraryInfo> {
  const available = await navigator.storage?.estimate?.().catch(() => undefined)
  const room = available?.quota && available.usage != null ? available.quota - available.usage : undefined
  if (room != null && room < file.size)
    throw new PackError('Free more browser storage before importing this library.')
  const content = await openArchive(file, signal, (p) => send({ progress: p * 0.1 }))
  let bytes = 0,
    records = 0,
    passages = 0
  const titles = new Set<string>()
  const editions = new Map<string, number[]>()
  const pending: Block[] = []
  function put(kind: string, key: Block['key'], data: Block['bytes']) {
    bytes += data.byteLength
    pending.push({ kind, key, bytes: data })
  }
  async function flush() {
    signal.throwIfAborted()
    if (!pending.length) return
    await transact(db, 'readwrite', (s) => {
      for (const part of pending) s.put(part.bytes, [id, part.kind, part.key])
    })
    pending.length = 0
  }
  if (content.vectors) {
    for (let pos = 0; pos < content.vectors.size; pos += vectorPart) {
      const v = new Int8Array(await content.vectors.slice(pos, pos + vectorPart).arrayBuffer())
      put('v', pos / vectorPart, v)
      if (pending.length >= 4) await flush()
    }
    await flush()
  }
  const reviewedTitles = new Set([
    ...modernNotes.map((note) => note.source.replace(/ · p\. \d+$/, '')),
    ...editionTitles,
  ])
  const encoder = new TextEncoder()
  let index = new LocalIndex()
  let block: LibraryRow[] = []
  let manifest: ReturnType<typeof readCounts> | undefined
  let lastProgress = 0
  for await (const line of linesInArchive(content.gzip, signal)) {
    if (!manifest) {
      manifest = readCounts(line)
      if (content.records != null && manifest.records !== content.records) throw new PackError(problem)
      continue
    }
    if (records >= manifest.records) throw new PackError(problem)
    const doc = readRow(line)
    titles.add(doc.title)
    if (reviewedTitles.has(doc.title) || / · (?:ANF [1-9]|NPNF II?\.\d+)$/.test(doc.title)) {
      const title = fatherEdition(doc.title)
      const list = editions.get(title) ?? []
      for (const location of new Set(doc.locations)) {
        if (/^p\. \d{1,3}$/.test(location)) list.push(Number(location.slice(3)), records)
      }
      editions.set(title, list)
    }
    passages += doc.locations.length
    index.add(records, doc)
    block.push(doc)
    records++
    if (block.length === chunkRecords || records === manifest.records) {
      put(
        'b',
        Math.floor((records - 1) / chunkRecords),
        deflateSync(encoder.encode(JSON.stringify(block)), { level: 1 }),
      )
      block = []
    }
    if (records % segmentRecords === 0 || records === manifest.records) {
      for (const [i, items] of index.bins.entries())
        if (items.length)
          put('s', partKey(Math.floor((records - 1) / segmentRecords), i), Uint32Array.from(items))
      index = new LocalIndex()
    }
    if (pending.length >= 8 || records === manifest.records) await flush()
    if (performance.now() - lastProgress > 140) {
      send({ progress: 0.1 + (0.89 * records) / manifest.records })
      lastProgress = performance.now()
    }
  }
  if (
    !manifest ||
    manifest.records !== records ||
    manifest.titles !== titles.size ||
    manifest.passages !== passages
  )
    throw new PackError(problem)
  for (const [title, rows] of editions) if (rows.length) put('p', title, Uint32Array.from(rows))
  await flush()
  return { id, records, passages, titles: titles.size, bytes, semantic: !!content.vectors }
}
async function install(db: IDBDatabase, file: File) {
  const id = crypto.randomUUID()
  const previous = await current(db)
  try {
    const info = await stage(db, file, id)
    signal.throwIfAborted()
    await transact(db, 'readwrite', (s) => {
      s.put(info, meta)
      if (previous) s.delete(range(previous.id))
    })
    return info
  } catch (err) {
    await transact(db, 'readwrite', (s) => s.delete(range(id))).catch(() => {})
    throw err
  }
}
async function readRows(db: IDBDatabase, id: string, seqs: number[]) {
  const keys = [...new Set(seqs.map((seq) => Math.floor(seq / chunkRecords)))]
  const blocks = await readParts<Uint8Array>(
    db,
    keys.map((k) => [id, 'b', k]),
  )
  const decoder = new TextDecoder()
  const docs = blocks.map((b) => JSON.parse(decoder.decode(inflateSync(b))) as LibraryRow[])
  return (seq: number) => docs[keys.indexOf(Math.floor(seq / chunkRecords))][seq % chunkRecords]
}

// Page numbers belong to individual works and editions. Return all matching
// chunks on a page, including when it straddles a storage group boundary.
async function pages(db: IDBDatabase, id: string, refs: Omit<Match, 'passage'>[]) {
  const requested = new Map<
    string,
    { ref: Omit<Match, 'passage'>; title: string; page: number; ids: number[] }
  >()
  for (const ref of refs) {
    const m = /^(.+) · p\. (\d{1,3})$/.exec(ref.source)
    if (m && !requested.has(ref.source))
      requested.set(ref.source, { ref, title: m[1], page: Number(m[2]), ids: [] })
  }
  const entries = [...requested.values()]
  const works = [...new Set(entries.map((row) => row.title))]
  const lists = await readParts<Uint32Array | undefined>(
    db,
    works.map((t) => [id, 'p', t]),
  )
  for (const entry of entries) {
    const list = lists[works.indexOf(entry.title)]
    if (list)
      for (let i = 0; i < list.length && entry.ids.length < 12; i += 2)
        if (list[i] === entry.page) entry.ids.push(list[i + 1])
  }
  const records = entries.flatMap((x) => x.ids)
  if (!records.length) return []
  const row = await readRows(db, id, records)
  const matches: Match[] = []
  for (const { ref, title, page, ids } of entries) {
    const parts: string[] = []
    for (const seq of ids) {
      const doc = row(seq)
      if (fatherEdition(doc.title) !== title) continue
      const text = doc.body.split('\n')
      doc.locations.forEach((where, i) => {
        if (where === 'p. ' + page) parts.push(text[i])
      })
    }
    if (parts.length) matches.push({ ...ref, passage: parts.join(' ').slice(0, 5500) })
  }
  return matches
}

async function search(db: IDBDatabase, action: Extract<BookAction, { op: 'search' | 'pages' }>) {
  const info = await current(db)
  if (!info || info.id !== action.id)
    throw new PackError('The library changed. Reopen offline tools and try again.')
  if (action.op === 'pages') return pages(db, info.id, action.refs)
  const words = queryWords(action.query)
  if (!words.length) return []
  const segments = Math.ceil(info.records / segmentRecords)
  const keys: number[] = []
  for (let segment = 0; segment < segments; segment++)
    for (const shard of new Set(words.map(wordShard))) keys.push(partKey(segment, shard))
  const parts = await readParts<Uint32Array>(
    db,
    keys.map((k) => [info.id, 's', k]),
  )
  signal.throwIfAborted()
  const lex = keywordScores(info.records, words, new Map(keys.map((k, i) => [k, parts[i]])))
  let scores: Float32Array | undefined
  if (info.semantic && action.vector) {
    scores = new Float32Array(info.records)
    const vectorKeys = Array.from({ length: Math.ceil((info.records * 384) / vectorPart) }, (_, n) => [
      info.id,
      'v',
      n,
    ])
    const all = await readParts<Int8Array>(db, vectorKeys)
    for (const [i, v] of all.entries()) {
      signal.throwIfAborted()
      scores.set(vectorScores(action.vector, v), (i * vectorPart) / 384)
    }
  }
  const ranked = rankRecords(lex, scores)
  const matches: Match[] = []
  const secondary: Match[] = []
  const seen = new Set<string>()
  const seenTitles = new Set<string>()
  for (let n = 0; n < ranked.length && matches.length < 8; n += 12) {
    signal.throwIfAborted()
    const ids = ranked.slice(n, n + 12)
    const row = await readRows(db, info.id, ids)
    for (const seq of ids) {
      const doc = row(seq)
      const item = bestPassage(doc, words, !!scores)
      if (!item || seen.has(item.source)) continue
      const list = seenTitles.has(doc.title) ? secondary : matches
      list.push(item)
      seen.add(item.source)
      seenTitles.add(doc.title)
    }
  }
  return [...preferPhrase(matches, words), ...preferPhrase(secondary, words)].slice(0, 8)
}
async function run(action: BookAction): Promise<BookAnswer> {
  const db = await database()
  try {
    if (action.op === 'info') return { info: await current(db) }
    if (action.op === 'search' || action.op === 'pages') return { matches: await search(db, action) }
    const change = async () => {
      if (action.op === 'install') return { info: await install(db, action.file) }
      await transact(db, 'readwrite', (s) => s.clear())
      return {}
    }
    if (!navigator.locks) return await change()
    return await navigator.locks.request(dbName, { ifAvailable: true }, async (lock) => {
      if (!lock) throw new PackError('Another tab is updating your library. Try again when it finishes.')
      // Reclaim only abandoned, unpublished parts after a browser interruption.
      if (action.op === 'install') {
        const info = await current(db)
        await transact(db, 'readwrite', (s) => {
          if (!info) {
            s.clear()
            return
          }
          s.delete(IDBKeyRange.bound([], [info.id], false, true))
          s.delete(IDBKeyRange.lowerBound([info.id, []]))
        })
      }
      return await change()
    })
  } finally {
    db.close()
  }
}
self.onmessage = ({ data }: { data: BookAction | { op: 'cancel' } }) => {
  if (data.op === 'cancel') {
    canceled.abort()
    return
  }
  run(data)
    .then(send)
    .catch((e) => {
      const issue = signal.aborted
        ? 'Import canceled.'
        : e instanceof PackError
          ? e.message
          : e?.name === 'QuotaExceededError'
            ? 'More browser storage is needed. Your previous library is unchanged.'
            : data.op === 'install'
              ? 'The library could not be imported. Check the file and available storage.'
              : 'Couldn’t read local books. Check browser storage and reopen the app.'
      send({ error: issue })
    })
}
