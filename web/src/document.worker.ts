// This module, including docx, is loaded only when an export is requested.
import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  Footer,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  TextRun,
} from 'docx'
import type { Turn } from './library.ts'
import { powerpoint, spreadsheet } from './office.ts'

type Citation = { title: string; url?: string }
type Contents = { question: string; answer: string; citations: Citation[] }

function paragraph(raw: string) {
  const heading = raw.match(/^#{1,6}\s+(.+)/)
  const bullet = /^[-*•]\s+/.test(raw)
  const text = heading?.[1] ?? raw.replace(/^[-*•]\s+/, '')
  const rtl = /^[^\p{Letter}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text)
  return new Paragraph({
    ...(heading && { heading: HeadingLevel.HEADING_2, keepNext: true }),
    ...(bullet && { bullet: { level: 0 } }),
    bidirectional: rtl,
    ...(rtl && { alignment: AlignmentType.RIGHT }),
    spacing: { before: heading ? 170 : 0, after: 130, line: 320 },
    children: text
      .split(/(\*\*[^*]+\*\*)/)
      .filter(Boolean)
      .map((part) => {
        const bold = /^\*\*[^*]+\*\*$/.test(part)
        return new TextRun({
          text: bold ? part.slice(2, -2) : part,
          bold: bold || !!heading,
          rightToLeft: rtl,
          size: heading ? 29 : 23,
          color: heading ? '123B6B' : '223650',
        })
      }),
  })
}

function reference({ title, url }: Citation, index: number) {
  const label = '[' + (index + 1) + '] ' + title
  const link = url ? new URL(url) : undefined
  if (link && (link.protocol !== 'https:' || link.username || link.password)) throw Error()
  return new Paragraph({
    spacing: { after: 110 },
    children: link
      ? [
          new ExternalHyperlink({
            link: link.href,
            children: [
              new TextRun({ text: label + ' (' + link.hostname + ')', style: 'Hyperlink', size: 21 }),
            ],
          }),
        ]
      : [new TextRun({ text: label, size: 21, color: '334B68' })],
  })
}

async function create({ question, answer, citations }: Contents) {
  const lines = answer
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const document = new Document({
    creator: 'CopticGPT',
    title: question || 'CopticGPT study notes',
    sections: [
      {
        properties: { page: { margin: { top: 1200, bottom: 1200, left: 1200, right: 1200 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    children: ['CopticGPT    ·    ', PageNumber.CURRENT],
                    size: 18,
                    color: '57708C',
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            heading: HeadingLevel.TITLE,
            spacing: { after: 260 },
            children: [
              new TextRun({
                text: question || 'CopticGPT',
                font: 'Georgia',
                size: 40,
                bold: true,
                color: '0A2B60',
              }),
            ],
          }),
          ...lines.map(paragraph),
          ...(citations.length
            ? [
                new Paragraph({
                  text: 'References',
                  heading: HeadingLevel.HEADING_1,
                  keepNext: true,
                  spacing: { before: 290, after: 180 },
                }),
                ...citations.map(reference),
              ]
            : []),
        ],
      },
    ],
  })
  return Packer.toBlob(document)
}

type ExportRequest = { format: 'docx' | 'xlsx' | 'pptx' } & Pick<
  Turn,
  'question' | 'answer' | 'sources' | 'links'
>
self.onmessage = async ({ data }: MessageEvent<ExportRequest>) => {
  self.onmessage = null
  try {
    const { format, question, answer, sources, links } = data
    const turn: Turn = { kind: 'AI', question, answer, sources, links }
    if (format === 'xlsx') self.postMessage(await spreadsheet(turn))
    else if (format === 'pptx') self.postMessage(await powerpoint(turn))
    else if (format === 'docx') {
      const citations = sources.map((title, i) => ({ title, url: links?.[i] ?? undefined }))
      self.postMessage(await create({ question, answer, citations }))
    } else self.postMessage(null)
  } catch {
    self.postMessage(null)
  }
}
