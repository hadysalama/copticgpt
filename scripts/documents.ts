import { createHash } from 'node:crypto'
import { readFile, realpath } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { extractText } from 'unpdf'
import mammoth from 'mammoth'
import type { Chunk } from '../epignosis/pinecone.ts'

export async function extract(path: string) {
  // Only explicitly named books. Check the target too, before reading anything.
  const file = await realpath(path)
  for (const name of [path, file]) {
    if (/key|secret|credential|password|token|\.env/i.test(basename(name))) {
      throw new Error('Credential files are excluded.')
    }
  }
  const ext = extname(file).toLowerCase()
  if (!['.pdf', '.txt', '.md', '.docx'].includes(ext))
    throw new Error('Expected a PDF, DOCX, Markdown or text file.')
  const buffer = await readFile(file)
  if (ext === '.pdf') return (await extractText(new Uint8Array(buffer), { mergePages: false })).text
  if (ext === '.docx') return [(await mammoth.extractRawText({ buffer })).value]
  return buffer.toString('utf8').split('\f')
}

export function chunks(title: string, pages: string[]): Chunk[] {
  const book = createHash('sha256').update(title).digest('hex').slice(0, 24)
  const result: Chunk[] = []
  for (const [index, raw] of pages.entries()) {
    const text = raw
      .normalize('NFKC')
      .replace(/https?:\/\/coptic-treasures\.com\/?|coptic treasures/giu, ' ')
      .replace(/ی/g, 'ي')
      .replace(/ک/g, 'ك')
      .replace(/\s+/gu, ' ')
      .trim()
    let part = 0
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + 1100, text.length)
      if (end < text.length) {
        const space = text.lastIndexOf(' ', end)
        if (space - start > 700) end = space
      }
      part++
      const location = pages.length > 1 ? 'p. ' + (index + 1) : 'section ' + part
      result.push({
        id: book + '-' + (index + 1) + '-' + part,
        source: title + ' · ' + location,
        text: text.slice(start, end).trim(),
      })
      if (end === text.length) break
      start = end - 100
      const space = text.indexOf(' ', start)
      if (space > start && space < end) start = space + 1
    }
  }
  return result
}
