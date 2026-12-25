import { earlyData, earlyLabels } from './earlyData.ts'

const books = new Map(earlyData.map(([id, title, url]) => [title, { id, url }]))

export function earlyPageLink(id: string, url: string, index: number) {
  const leaf = earlyLabels[id]?.[1][index]
  if (!leaf) return url
  return url + (url.startsWith('https://commons.wikimedia.org/') ? '&page=' : '#page=') + leaf
}

// Grouped records keep their stable one-based ordinal. Only translate the
// ordinal for an exact, reviewed edition and a known section of that book.
export function bookCitation(title: string, location: string): { source: string; url?: string } {
  const original = { source: title + ' · ' + location }
  const book = books.get(title)
  if (!book) return original
  const labels = earlyLabels[book.id]?.[0]
  if (!labels) return { ...original, url: book.url }
  const page = /^p\. ([1-9]\d*)$/.exec(location)
  const i = page ? Number(page[1]) - 1 : labels.length === 1 && /^section [1-9]\d*$/.test(location) ? 0 : -1
  if (!labels[i]) return original
  return { source: title + ' · ' + labels[i], url: earlyPageLink(book.id, book.url, i) }
}
