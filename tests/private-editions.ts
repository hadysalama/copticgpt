// Optional private library audit. This reports counts only and never opens
// document text or credentials. See docs/OFFLINE-LIBRARY.md.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { DatabaseSync } from 'node:sqlite'
import { fatherEdition } from '../web/src/fatherEditions.ts'
import { modernNotes } from '../web/src/commentary.ts'

const filename = process.argv[2]
if (!filename) throw Error('Supply the path to library.sqlite.')
const index: { works: string[]; sections: [number, string][]; refs: Record<string, number[]> } = JSON.parse(
  gunzipSync(readFileSync(new URL('../web/public/bible/fathers.json.gz', import.meta.url))).toString('utf8'),
)
const db = new DatabaseSync(filename, { readOnly: true })
const pages = new Set<string>()
try {
  const rows = db.prepare(
    "select title,locations from docs where title like '% · NPNF %' or title like '% · ANF %' or title like 'Fr. %'",
  )
  for (const { title, locations } of rows.iterate()) {
    if (typeof title !== 'string' || typeof locations !== 'string') throw Error('Invalid library row')
    for (const page of JSON.parse(locations)) pages.add(fatherEdition(title) + ' · ' + page)
  }
} finally {
  db.close()
}
let total = 0,
  joined = 0,
  john = 0
for (const [verse, pairs] of Object.entries(index.refs)) {
  for (let i = 0; i < pairs.length; i += 2) {
    const work = index.works[index.sections[pairs[i]][0]]
    total++
    if (pages.has(work + ' · p. ' + pairs[i + 1])) {
      joined++
      if (verse === '1John.5.16') john++
    }
  }
}
const modern = modernNotes.filter((n) => pages.has(n.source)).length
console.log({ references: total, mapped: joined, missing: total - joined, firstJohn516: john, modern })
if (!total || joined !== total || !john || modern !== modernNotes.length) process.exitCode = 1
