import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import {
  bestPassage,
  keywordScores,
  LocalIndex,
  linesInArchive,
  openArchive,
  PackError,
  partKey,
  preferPhrase,
  queryWords,
  rankRecords,
  readCounts,
  readRow,
  segmentRecords,
  vectorScores,
} from '../web/src/libraryIndex.ts'
import { bookTurn, privateRequest } from '../web/src/privateBooks.ts'

const en = {
  title: 'English notes',
  body: 'The first page.\nMercy and peace.',
  locations: ['p. 21', 'p. 22'],
  topics: 'Mercy',
}
const ar = { title: 'مثال', body: 'الصَّلَاة بداية الطريق.', locations: ['section 30'], topics: 'الصلاة' }
const counts = { records: 2, titles: 2, passages: 3 }
test('a chapter opening, introduction or reflection is not labelled as a direct verse quotation', () => {
  const match = {
    source: 'Study · p. 5',
    passage: 'Text from an imported book.',
    url: 'https://example.org/study',
  }
  const turn = bookTurn(
    'Malaty on Sirach 24',
    [
      { ...match, edition: 'chapter' },
      { ...match, edition: 'reflection', source: 'Meditation · p. 1' },
    ],
    false,
  )
  assert.match(turn.answer, /may come later/)
  assert.match(turn.answer, /short reflection/)
  assert.doesNotMatch(turn.answer, /footnotes/)
  assert.equal(turn.links?.[0], match.url)
  const intro = bookTurn('مقدمة المكابيين الثالث', [{ ...match, edition: 'introduction' }], false)
  assert.match(intro.answer, /مقدمة السفر/)
  assert.equal(intro.model, 'From your library')
})
const raw = [{ format: 'epignosis-library-v1', ...counts }, en, ar].map((x) => JSON.stringify(x)).join('\n')
const compressed = gzipSync(raw)
const vector = new Int8Array(384 * 2)
vector[0] = 127
vector[385] = 127
const contents = Buffer.concat([new Uint8Array(vector.buffer), compressed])
const meta = {
  format: 'epignosis-e5-v1',
  model: 'multilingual-e5-small',
  dimensions: 384,
  records: 2,
  sha256: createHash('sha256').update(contents).digest('hex'),
}
const pack = (changes = {}, bytes = contents) =>
  new Blob([JSON.stringify({ ...meta, ...changes }).padEnd(1024), bytes])
const clean = new AbortController().signal
const open = (file: Blob, signal = clean) => openArchive(file, signal, () => {})
test('Both mobile formats preserve Arabic and English, page labels and vector order', async () => {
  for (const file of [new Blob([compressed]), pack()]) {
    const { gzip, vectors, records } = await open(file)
    const lines: string[] = []
    for await (const line of linesInArchive(gzip, clean)) lines.push(line)
    assert.deepEqual(readCounts(lines[0]), counts)
    assert.deepEqual(lines.slice(1).map(readRow), [en, ar])
    if (file.size === compressed.length) assert.equal(vectors, undefined)
    else {
      assert.equal(records, 2)
      assert.deepEqual(new Int8Array(await vectors!.arrayBuffer()), vector)
    }
  }
})
test('older iOS can stream a private library and rejects damaged or oversized gzip trailers', async () => {
  const native = globalThis.DecompressionStream
  Reflect.deleteProperty(globalThis, 'DecompressionStream')
  const decode = async (file: Blob) => {
    const result = []
    for await (const line of linesInArchive(file, new AbortController().signal)) result.push(line)
    return result
  }
  try {
    const bytes = gzipSync(raw.repeat(2000), { level: 0 })
    assert.ok(bytes.length > 512 * 1024)
    assert.deepEqual(await decode(new Blob([bytes])), raw.repeat(2000).split('\n'))
    const corrupt = Uint8Array.from(bytes)
    corrupt[corrupt.length - 8] ^= 1
    await assert.rejects(decode(new Blob([corrupt])))
    await assert.rejects(decode(new Blob([bytes.slice(0, -2)])))
    await assert.rejects(decode(new Blob([compressed, compressed])))
    const huge = Uint8Array.from(compressed)
    huge.fill(255, huge.length - 4)
    await assert.rejects(decode(new Blob([huge])))
  } finally {
    globalThis.DecompressionStream = native
  }
})
test('Reject malformed, modified and canceled private files before activating a library', async () => {
  const changed = Buffer.from(contents)
  changed[10] ^= 1
  for (const file of [
    pack({}, changed),
    pack({ dimensions: 1024 }),
    pack({ records: 0 }),
    pack({ model: 'unknown' }),
    pack({ records: 99 }),
    new Blob(['not a book']),
  ]) {
    await assert.rejects(open(file), PackError)
  }
  await assert.rejects(open(pack(), AbortSignal.abort()), { name: 'AbortError' })
  assert.throws(
    () => readCounts(JSON.stringify({ ...counts, format: 'epignosis-library-v1', titles: 3 })),
    PackError,
  )
  for (const change of [
    { title: 'bad\nlabel' },
    { body: 'single paragraph' },
    { topics: '' },
    { locations: ['p. 2', 'bad location'] },
    { body: 'x'.repeat(18000) + '\nend' },
  ]) {
    assert.throws(() => readRow(JSON.stringify({ ...en, ...change })), PackError)
  }
})
test('Keyword postings span segments and preserve true excerpt and page matches', () => {
  const parts = new Map<number, Uint32Array>()
  for (const [i, doc] of [en, ar].entries()) {
    const local = new LocalIndex()
    local.add(i * segmentRecords, doc)
    local.bins.forEach((entries, key) => parts.set(partKey(i, key), Uint32Array.from(entries)))
  }
  const lookup = (text: string) => rankRecords(keywordScores(segmentRecords + 1, queryWords(text), parts))
  assert.deepEqual(lookup('the MÉRCY'), [0])
  assert.deepEqual(lookup('الصـلاة'), [segmentRecords])
  assert.deepEqual(lookup('missing word'), [])
  assert.deepEqual(queryWords('متى ٥:١٨'), ['متي', '5', '18'])
  assert.deepEqual(bestPassage(en, ['mercy'], false), {
    source: 'English notes · p. 22',
    passage: 'Mercy and peace.',
  })
  assert.equal(bestPassage(en, ['unrelated'], false), undefined)
  assert.equal(bestPassage(ar, ['prayer'], true)?.source, 'مثال · section 30')
  const pages = [
    { source: '1', passage: 'A father heard his confession.' },
    { source: '2', passage: 'A father of confession listens.' },
  ]
  assert.equal(preferPhrase(pages, queryWords('Father of confession'))[0].source, '2')
})
test('Signed bytes preserve direction and hybrid search rewards evidence in both rankings', () => {
  const question = new Float32Array(384)
  question[1] = 4
  const scores = vectorScores(question, vector)
  assert.deepEqual(Array.from(scores), [0, 1])
  assert.deepEqual(rankRecords(new Float32Array([3, 2]), scores), [1, 0])
  assert.throws(() => vectorScores(new Float32Array(384), vector), PackError)
  assert.throws(() => vectorScores(question, vector.subarray(1)), PackError)
  question[0] = NaN
  assert.throws(() => vectorScores(question, vector), PackError)
})
test('Personal book commands stay local and ordinary requests retain their mode', () => {
  for (const question of [
    'Search my books for mercy',
    'Please find in my books:mercy',
    'search my local library for mercy',
  ])
    assert.deepEqual(privateRequest(question, false), { term: 'mercy', explain: false })
  assert.deepEqual(privateRequest('Ask my books about mercy'), { term: 'mercy', explain: true })
  assert.deepEqual(privateRequest('  اسأل مكتبتي عن الصلاة'), { term: 'الصلاة', explain: true })
  assert.equal(privateRequest('Search the library for mercy', false), undefined)
  assert.equal(privateRequest('Search the library for my namesake', false), undefined)
  assert.equal(privateRequest('What is a prayer book?'), undefined)
  const turn = bookTurn('mercy', [bestPassage(en, ['mercy'], false)!], false)
  assert.equal(turn.kind, 'Offline')
  assert.deepEqual(turn.sources, ['English notes · p. 22'])
  assert.equal(turn.answer, 'Mercy and peace. [1]')
})

test('Offline patristic pages keep their edition, external link and uncertainty', async () => {
  const { fatherEdition } = await import('../web/src/fatherEditions.ts')
  const full =
    'John Cassian · The Conferences of John Cassian. Part II. Containing Conferences XI-XVII · NPNF II.11'
  const display = 'John Cassian · Conferences XI–XVII · NPNF II.11'
  assert.equal(fatherEdition(full), display)
  const other = full.replace('II.11', 'II.12')
  assert.equal(fatherEdition(other), other)
  const ref = {
    source: display + ' · p. 419',
    verse: '1 John 5:16',
    passage: 'Sample page.',
    url: 'https://ccel.org/ccel/schaff/npnf211/npnf211.iv.v.ii.ix.html',
  }
  const turn = bookTurn('1 John 5:16', [ref], false)
  assert.match(turn.answer, /footnotes/)
  assert.deepEqual(turn.links, [ref.url])
  assert.deepEqual(turn.sources, [ref.source])
  assert.equal(turn.kind, 'Offline')
})
