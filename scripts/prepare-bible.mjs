// Run manually with Node 24. Normal app builds consume the committed packs.
// With an argument, read the eBible.org ZIPs from that directory instead.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import JSZip from 'jszip'
import { scriptureBooks } from '../epignosis/scripture.ts'

// Pin extracted VPL bytes because eBible.org can repackage the same text.
const sources = [
  ['en', 'eng-web', '1bb33b7f94b54c8dc57a38c6f105672c8757339915c5ff52e9db10e852338b21'],
  ['ar', 'arb-vd', 'd4c5f88685286f43d1bbd406883adda836d7ca2a69febe5af7b0d3c2d5841e93'],
  ['cop', 'copbhc', 'd50ec676d92e1102a3d659189e2dee5db77b8ffa0747c05aa9c151e5fe0d8628'],
]

const titles = new Map(scriptureBooks.map(({ vpl, aliases }) => [vpl, aliases]))

async function prepare([language, id, checksum]) {
  const filename = id + '_vpl.zip'
  const source = 'https://ebible.org/Scriptures/' + filename
  let archive
  if (process.argv[2]) {
    archive = await readFile(join(process.argv[2], filename))
  } else {
    const response = await fetch(source, { signal: AbortSignal.timeout(60_000) })
    if (!response.ok) throw Error(`Cannot download ${filename} (HTTP ${response.status}).`)
    archive = await response.arrayBuffer()
  }
  const zip = await JSZip.loadAsync(archive)
  const bytes = await zip.file(id + '_vpl.txt').async('nodebuffer')
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (hash !== checksum)
    throw Error(`Review the new ${id} text and license before updating the pin (${hash}).`)

  const books = new Map()
  let count = 0
  for (const line of bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)) {
    if (!line) continue
    const match = /^([A-Z0-9]{3}) ([1-9]\d*):([1-9]\d*) (.*)$/u.exec(line)
    if (!match || !titles.has(match[1])) throw Error('Unrecognized VPL line or book.')
    const [, code, chapter, verse, text] = match
    if (!books.has(code)) {
      const aliases = titles.get(code)
      books.set(code, { code, name: aliases[language === 'ar' ? 1 : 0], aliases, chapters: [] })
    }
    // Sparse chapters must retain the publisher's verse numbers.
    const verses = (books.get(code).chapters[Number(chapter) - 1] ??= [])
    const index = Number(verse) - 1
    if (index in verses) throw Error(`Duplicate ${code} ${chapter}:${verse}`)
    verses[index] = text || null
    if (text) count++
  }
  const pack = gzipSync(JSON.stringify({ language, source, books: [...books.values()] }), { level: 9 })
  console.log(`${id}: ${books.size} books, ${count} nonempty verses, ${pack.length} bytes`)
  return [language, pack]
}

const output = new URL('../web/public/bible/', import.meta.url)
const packs = await Promise.all(sources.map(prepare))
await mkdir(output, { recursive: true })
for (const [lang, bytes] of packs) await writeFile(new URL(lang + '.json.gz', output), bytes)
