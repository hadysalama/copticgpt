import PptxGenJS from 'pptxgenjs'
import JSZip from 'jszip'
import { sourceLink, type Turn } from './library.ts'

const navy = '0A2B60',
  blue = '0B4DA5',
  gold = 'F0C46D',
  ivory = 'FFFCF5'
const office = 'application/vnd.openxmlformats-officedocument.'
const rtl = (s: string) => /^[^\p{Letter}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(s)
const clean = (s: string) =>
  s.replace(
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff\u202a-\u202e\u2066-\u2069]/gu,
    '',
  )
const paragraphs = (s: string) =>
  clean(s)
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean)
const unmark = (s: string) => s.replace(/^#{1,6}\s+/, '').replace(/\*\*([^*]+)\*\*/g, '$1')

// Estimate line length in em units without loading fonts, images or a DOM in the worker.
function width(c: string) {
  if (/\p{Mark}/u.test(c)) return 0
  if (/[ ilI.,'!|:;]/.test(c)) return 0.32
  if (/[MW@%]|[\u2e80-\u9fff]|\p{Extended_Pictographic}/u.test(c)) return 1.05
  return /[A-Z]|\p{Script=Arabic}|\p{Script=Hebrew}|\p{Script=Coptic}/u.test(c) ? 0.78 : 0.59
}
function lines(value: string, limit: number) {
  const result: string[] = []
  let line = '',
    used = 0
  const flush = () => {
    if (line) result.push(line)
    line = ''
    used = 0
  }
  for (const word of value.split(/\s+/)) {
    const size = Array.from(word).reduce((n, c) => n + width(c), 0)
    if (used + size + 0.32 > limit) flush()
    if (line) {
      line += ' '
      used += 0.32
    }
    for (const c of word) {
      if (used + width(c) > limit) flush()
      line += c
      used += width(c)
    }
  }
  flush()
  return result
}

export async function powerpoint(turn: Turn): Promise<Blob> {
  const presentation = new PptxGenJS()
  presentation.layout = 'LAYOUT_WIDE'
  presentation.author = 'CopticGPT'
  presentation.company = 'CopticGPT'
  presentation.title = 'CopticGPT study notes'
  presentation.theme = { headFontFace: 'Georgia', bodyFontFace: 'Arial' }
  let page = 0
  function newPage(section: string, cover = false) {
    const slide = presentation.addSlide()
    slide.background = { color: cover ? navy : ivory }
    const label = (
      text: string,
      x: number,
      y: number,
      w: number,
      color: string,
      align: 'left' | 'right' = 'left',
    ) =>
      slide.addText(text, {
        x,
        y,
        w,
        h: 0.37,
        margin: 0,
        fontFace: 'Arial',
        fontSize: 16,
        bold: true,
        color,
        align,
      })
    label('CopticGPT', 0.85, 0.42, 5, cover ? gold : blue)
    label(section, 6.3, 0.42, 6.18, cover ? ivory : navy, 'right')
    slide.addShape(presentation.ShapeType.rect, {
      x: 0.85,
      y: 1.01,
      w: 11.63,
      h: 0.038,
      fill: { color: gold },
      line: { transparency: 100 },
    })
    label(String(++page).padStart(2, '0'), 11.41, 6.75, 1.07, cover ? gold : blue, 'right')
    return slide
  }
  const question = clean(turn.question).trim() || 'CopticGPT study notes'
  const coverLines = lines(question, 18)
  for (let i = 0; i < coverLines.length; i += 6) {
    const slide = newPage('Study question', true)
    const text = coverLines.slice(i, i + 6).join('\n')
    slide.addText(text, {
      x: 0.85,
      y: 1.4,
      w: 11.63,
      h: 5,
      margin: 0,
      valign: 'middle',
      fontFace: rtl(question) ? 'Arial' : 'Georgia',
      fontSize: 36,
      color: ivory,
      align: rtl(question) ? 'right' : 'left',
      rtlMode: rtl(question),
      wrap: false,
      paraSpaceAfter: 0,
    })
  }
  function section(title: string, items: string[], size: number) {
    let slide: ReturnType<typeof newPage> | undefined
    let y = 0
    const lineHeight = (size / 72) * 1.57
    const maxLines = Math.floor(5.18 / lineHeight)
    for (const item of items) {
      const parts = lines(unmark(item), 753 / size)
      for (let start = 0; start < parts.length; start += maxLines) {
        const block = parts.slice(start, start + maxLines)
        const h = block.length * lineHeight
        if (!slide || y + h > 6.62) {
          slide = newPage(title)
          y = 1.4
        }
        const heading = /^#{1,6}\s/.test(item)
        slide.addText(block.join('\n'), {
          x: 0.85,
          y,
          w: 11.63,
          h,
          margin: 0,
          fontFace: 'Arial',
          fontSize: size,
          color: heading ? blue : navy,
          bold: heading,
          paraSpaceAfter: 0,
          align: rtl(item) ? 'right' : 'left',
          rtlMode: rtl(item),
          valign: 'top',
          wrap: false,
        })
        y += h + 0.19
      }
    }
  }
  section('Study notes', paragraphs(turn.answer), 22)
  section(
    'References',
    turn.sources.map((s, i) => {
      const link = sourceLink(turn, i)
      return '[' + (i + 1) + '] ' + clean(s) + (link ? '   ' + link.href : '')
    }),
    18,
  )
  const data = (await presentation.write({ outputType: 'arraybuffer', compression: true })) as ArrayBuffer
  return new Blob([data], { type: office + 'presentationml.presentation' })
}

const xml = (s: string) =>
  clean(s)
    .replace(/_x[\da-f]{4}_/gi, (token) => '_x005F_' + token.slice(1))
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const refs = (s: string) => [...new Set(s.match(/\[\d+\]/g) ?? [])].join(' ')
const stripRefs = (s: string) => s.replace(/\s*\[\d+\]/g, '').trim()
const numeric = (s: string) => /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s) && s.replace(/[-.]/g, '').length <= 15

function rowsFor(answer: string) {
  const raw = paragraphs(answer)
  const cells = raw.map((line) =>
    line
      .replace(/^\||\|(?=\s*(?:\[\d+\]\s*)*$)/g, '')
      .split('|')
      .map((s) => unmark(s.trim())),
  )
  const count = cells[0]?.length ?? 0
  if (count >= 2 && count <= 24 && cells.length > 1 && cells.every((r) => r.length === count)) {
    const divider = cells[1].every((s) => /^:?-{3,}:?$/.test(stripRefs(s)))
    const labels = cells[0].map(stripRefs)
    // Leave ambiguous text-only rows in the data so filtering never hides a first result.
    const named = labels.some((s) =>
      /^(#|term|name|title|date|number|topic|book|chapter|verse|word|meaning|example|description|count|year|reference|source|المصطلح|الاسم|السفر|المعنى|مثال|العدد|المصدر)$/iu.test(
        s,
      ),
    )
    const hasHeader =
      divider ||
      named ||
      (cells[0].every((s) => /^[\p{L}#]/u.test(s) && s.length <= 50 && !refs(s)) &&
        cells[1].some((s) => numeric(stripRefs(s))))
    const headers = hasHeader ? labels : cells[0].map((_, i) => 'Column ' + (i + 1))
    const start = divider ? 2 : hasHeader ? 1 : 0
    const common = refs(raw.slice(0, start).join(' '))
    const rows = cells.slice(start).map((r) => [...r.map(stripRefs), refs(r.join(' ')) || common])
    if (rows.length)
      return {
        headers: [...headers, 'Citations'],
        rows,
        widths: [
          ...headers.map((h, i) =>
            Math.min(52, Math.max(18, h.length + 6, ...rows.map((r) => r[i].length + 3))),
          ),
          18,
        ],
      }
  }
  return {
    headers: ['Paragraph', 'Study notes', 'Citations'],
    rows: raw.map((p, i) => [String(i + 1), unmark(stripRefs(p)), refs(p)]),
    widths: [16, 87, 20],
  }
}

const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const packageNs = 'http://schemas.openxmlformats.org/package/2006/'
// The only relationships are internal workbook parts. URLs remain ordinary text.
const relations = (pairs: string[][]) =>
  '<Relationships xmlns="' +
  packageNs +
  'relationships">' +
  pairs
    .map(([type, path], i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${type}" Target="${path}"/>`)
    .join('') +
  '</Relationships>'

function styles() {
  const font = (color: string, size: number, bold = false) =>
    `<font>${bold ? '<b/>' : ''}<sz val="${size}"/><color rgb="FF${color}"/><name val="Arial"/></font>`
  const fills = [navy, blue, gold, 'F2F6FC']
    .map(
      (c) =>
        `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`,
    )
    .join('')
  const formats = [
    [0, 0],
    [1, 2],
    [2, 4],
    [3, 3],
    [0, 5],
  ]
    .map(
      ([fontId, fillId]) =>
        `<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="0" xfId="0" applyAlignment="1" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1" readingOrder="0"/></xf>`,
    )
    .join('')
  return `<styleSheet xmlns="${main}">
    <fonts count="4">${font(navy, 12)}${font(ivory, 17, true)}${font(navy, 12, true)}${font('FFFFFF', 12, true)}</fonts>
    <fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills}</fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="5">${formats}</cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`
}

function sheet(name: string, question: string, headers: string[], rows: string[][], widths: number[]) {
  const column = (i: number) => String.fromCharCode(65 + i)
  const last = column(headers.length - 1)
  const columns = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')
  const data = [[name], [question], headers, ...rows]
    .map((row, i) => {
      const style = i < 3 ? i + 1 : i % 2 ? 0 : 4
      const height = Math.min(
        405,
        Math.max(
          i === 0 ? 38 : 30,
          ...row.map(
            (s, j) =>
              9 + 19 * lines(s, (i < 2 ? widths.reduce((a, b) => a + b, 0) : widths[j]) * 0.43).length,
          ),
        ),
      )
      const cells = row
        .map((s, j) => {
          const attrs = `r="${column(j)}${i + 1}" s="${style}"`
          if (i >= 3 && numeric(s)) return `<c ${attrs} t="n"><v>${s}</v></c>`
          return `<c ${attrs} t="inlineStr"><is><t xml:space="preserve">${xml(s)}</t></is></c>`
        })
        .join('')
      return `<row r="${i + 1}" ht="${height}" customHeight="1">${cells}</row>`
    })
    .join('')
  return `<worksheet xmlns="${main}">
    <sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
    <cols>${columns}</cols><sheetData>${data}</sheetData>
    <autoFilter ref="A3:${last}${rows.length + 3}"/>
    <mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells>
  </worksheet>`
}

export async function spreadsheet(turn: Turn): Promise<Blob> {
  const zip = new JSZip()
  const files = [
    ['workbook.xml', 'sheet.main'],
    ['styles.xml', 'styles'],
    ['worksheets/sheet1.xml', 'worksheet'],
    ['worksheets/sheet2.xml', 'worksheet'],
  ]
  zip.file(
    '[Content_Types].xml',
    `<Types xmlns="${packageNs}content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    ${files.map(([path, type]) => `<Override PartName="/xl/${path}" ContentType="${office}spreadsheetml.${type}+xml"/>`).join('')}
  </Types>`,
  )
  zip.file('_rels/.rels', relations([['officeDocument', 'xl/workbook.xml']]))
  zip.file(
    'xl/workbook.xml',
    `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>
    <sheet name="Study" sheetId="1" r:id="rId1"/><sheet name="Citations" sheetId="2" r:id="rId2"/>
  </sheets></workbook>`,
  )
  zip.file(
    'xl/_rels/workbook.xml.rels',
    relations([
      ['worksheet', 'worksheets/sheet1.xml'],
      ['worksheet', 'worksheets/sheet2.xml'],
      ['styles', 'styles.xml'],
    ]),
  )
  zip.file('xl/styles.xml', styles())
  const { headers, rows, widths } = rowsFor(turn.answer)
  zip.file(
    'xl/worksheets/sheet1.xml',
    sheet('CopticGPT   /   Study notes', turn.question, headers, rows, widths),
  )
  const citations = turn.sources.map((s, i) => [String(i + 1), s, sourceLink(turn, i)?.href ?? ''])
  zip.file(
    'xl/worksheets/sheet2.xml',
    sheet(
      'CopticGPT   /   Citations',
      turn.question,
      ['Reference', 'Source', 'Link'],
      citations,
      [16, 68, 53],
    ),
  )
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: office + 'spreadsheetml.sheet' })
}
