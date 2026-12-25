import { DatabaseSync } from 'node:sqlite'

export function openBooks(path: string) {
  const db = new DatabaseSync(path, { readOnly: true })
  const search = db.prepare('SELECT source, text FROM pages WHERE pages MATCH ? ORDER BY rank LIMIT 4')
  const count = Number(db.prepare('SELECT COUNT(DISTINCT title) AS count FROM books').get()?.count)
  return {
    count,
    search(question: string) {
      const terms =
        question
          .normalize('NFKC')
          .replace(/[\u0640\u064b-\u065f\u0670]/g, '')
          .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
          .toLowerCase()
          .match(/[\p{L}\p{N}]+/gu) ?? []
      const stop = 'the in and what is how does why can i tell me about did do من ما هو في على عن'.split(' ')
      const words = [...new Set(terms.filter((t) => !stop.includes(t)))].slice(0, 12)
      if (!words.length) return []
      return search.all(words.map((word) => '"' + word + '"').join(' OR ')).map((row) => ({
        source: String(row.source),
        text: String(row.text),
      }))
    },
  }
}
