import assert from 'node:assert/strict'
import { test } from 'node:test'
import JSZip from 'jszip'
import { powerpoint, spreadsheet } from '../web/src/office.ts'
import type { Turn } from '../web/src/library.ts'

const turn: Turn = {
  kind: 'AI',
  question: 'Prayer & <study>\u0001',
  answer: 'Term | Meaning | Example [1]\n\nLogos | Word | 2.5 [2]\n\n=1+2 | 001 | -4',
  sources: ['John & Luke', 'تفسير الإنجيل'],
  links: ['https://example.org/source', 'javascript:invalid'],
}
async function unpack(blob: Blob) {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  for (const file of zip.file(/\.rels$/)) {
    assert.doesNotMatch(await file.async('string'), /TargetMode="External"/)
  }
  return zip
}
test('spreadsheet keeps numbers numeric, IDs and formulas literal, and citations separate', async () => {
  const zip = await unpack(await spreadsheet(turn))
  const study = await zip.file('xl/worksheets/sheet1.xml')!.async('string')
  const citations = await zip.file('xl/worksheets/sheet2.xml')!.async('string')
  assert.match(study, /Prayer &amp; &lt;study&gt;<\/t>/)
  assert.match(study, /<c r="C4"[^>]* t="n"><v>2\.5<\/v>/)
  assert.match(study, /<v>-4<\/v>/)
  assert.match(study, />001<\/t>/)
  assert.match(study, />=1\+2<\/t>/)
  assert.doesNotMatch(study, /<f[ >]/)
  assert.match(study, />\[2\]<\/t>/)
  assert.match(study, />\[1\]<\/t>/)
  assert.match(citations, /تفسير الإنجيل/)
  assert.match(citations, /https:\/\/example.org\/source/)
  assert.doesNotMatch(citations, /javascript:/)
})
test('spreadsheet preserves paragraphs and deduplicates citation indexes', async () => {
  const zip = await unpack(await spreadsheet({ ...turn, answer: 'First [1] [2] [1]\n\nSecond [2]' }))
  const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string')
  assert.match(xml, />Paragraph<\/t>/)
  assert.match(xml, />First<\/t>/)
  assert.match(xml, />\[1\] \[2\]<\/t>/)
  assert.match(xml, /<c r="B5"[^>]*>.*>Second<\/t>/)
})
test('PowerPoint paginates long Arabic answers and keeps references as inert text', async () => {
  const zip = await unpack(await powerpoint({ ...turn, answer: 'يبدأ الإنجيل '.repeat(200) + 'ختام [2]' }))
  const pages = zip.file(/^ppt\/slides\/slide\d+\.xml$/)
  assert(pages.length > 3)
  const text = (await Promise.all(pages.map((page) => page.async('string')))).join('')
  assert.match(text, /rtl="1"/)
  assert.match(text, /Prayer &amp; &lt;study&gt;/)
  assert.match(text, /ختام/)
  assert.match(text, /تفسير الإنجيل/)
  assert.match(text, /https:\/\/example.org\/source/)
  assert.doesNotMatch(text, /javascript:/)
})

test('a pipe list without column labels retains its first record under the filter', async () => {
  const zip = await unpack(await spreadsheet({ ...turn, answer: 'Moses | Exodus\n\nPaul | Romans' }))
  const xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string')
  assert.match(xml, />Column 1<\/t>/)
  assert.match(xml, /<c r="A4"[^>]*>.*>Moses<\/t>/)
  assert.match(xml, /<autoFilter ref="A3:C5"/)
})
