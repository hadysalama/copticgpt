import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { earlyLabels } from '../web/src/earlyData.ts'
import { bookCitation } from '../web/src/earlyLocations.ts'
import { earlyBooks, earlyWorks, openEarlyWork } from '../web/src/earlyWorks.ts'
import { earlySearchTerm, searchEarlyTexts } from '../web/src/earlySearch.ts'
import { bookTurn } from '../web/src/privateBooks.ts'
import { bestPassage } from '../web/src/libraryIndex.ts'
import { selectPassages } from '../epignosis/pinecone.ts'

const realFetch = globalThis.fetch
let calls: string[] = []
globalThis.fetch = async (input, init) => {
  const url = String(input)
  calls.push(url)
  assert.match(url, /^\/bible\/early-[0-7]\.json\.gz$/)
  assert.equal(init?.redirect, 'error')
  assert.equal(init?.mode, 'same-origin')
  const body = await readFile(new URL('../web/public' + url, import.meta.url))
  // Hosts may transparently decompress gzip assets.
  return new Response(new Uint8Array(calls.length % 2 ? body : gunzipSync(body)))
}
after(() => {
  globalThis.fetch = realFetch
})

test('the public reader contains reviewed texts once and keeps online-only editions out of its files', async () => {
  calls = []
  const ids = new Set(earlyWorks.map((work) => work.id))
  assert.equal(ids.size, earlyWorks.length)
  assert.equal(earlyWorks.filter((book) => !book.sections).length, 313)
  assert.ok(earlyWorks.length >= 456)
  for (const work of earlyWorks) {
    assert.equal(work.id, createHash('sha256').update(work.title).digest('hex').slice(0, 16))
    assert.equal(work.title, [work.author, work.work, work.edition].join(' · '))
    const url = new URL(work.url)
    assert.equal(url.protocol, 'https:')
    assert.equal(url.username + url.password, '')
    if (!work.sections) assert.equal(url.hostname, 'ccel.org')
    else
      assert.ok(
        ['www.tertullian.org', 'tertullian.org', 'archive.org', 'commons.wikimedia.org'].includes(
          url.hostname,
        ),
      )
  }
  for await (const { work, parts } of earlyBooks()) {
    assert.ok(ids.delete(work.id))
    assert.equal(parts.length, work.sections)
    assert.equal(new Set(parts.map((r) => r.label)).size, work.sections)
    if (Object.hasOwn(earlyLabels, work.id)) {
      const [labels, leaves] = earlyLabels[work.id]
      assert.deepEqual(
        labels,
        parts.map((p) => p.label),
      )
      assert.ok(!leaves.length || leaves.length === parts.length)
      for (const [index, part] of parts.entries()) {
        const location = parts.length === 1 ? 'section 1' : 'p. ' + (index + 1)
        assert.deepEqual(bookCitation(work.title, location), {
          source: work.title + ' · ' + part.label,
          url: part.url,
        })
      }
    }
  }
  assert.equal(ids.size, 313)
  assert.equal(new Set(calls).size, 8)
  assert.equal(calls.length, 8)
  const reference = earlyWorks.find((book) => !book.sections)!
  await assert.rejects(openEarlyWork(reference.id), /no bundled text/i)
  await assert.rejects(openEarlyWork('../unknown'), /no bundled text/i)
  assert.equal(calls.length, 8)
})

test('a printed page and a scan leaf stay distinct in the reader, Pinecone matches and offline book searches', async () => {
  const book = earlyWorks.find((row) => row.work.startsWith('Letter 39 to John of Antioch'))!
  const parts = await openEarlyWork(book.id)
  assert.equal(parts.length, 5)
  assert.match(parts[0].url, /&page=295$/)
  assert.match(parts[2].label, /p\. 252/)
  assert.match(parts[2].url, /&page=296$/)
  const hit = { title: book.title, body: parts[2].text, topics: 'unmixed union', locations: ['p. 3'] }
  const text = hit.body.replace(/\s+/g, ' ')
  const [online] = selectPassages('unmixed union', [
    { ...hit, body: text, locations: JSON.stringify(hit.locations) },
  ])
  const offline = bestPassage({ ...hit, body: text }, ['unmixed', 'union'], false)!
  assert.equal(online.source, book.title + ' · ' + parts[2].label)
  assert.equal(online.url, parts[2].url)
  assert.equal(online.source, offline.source)
  assert.equal(online.url, offline.url)
  assert.deepEqual(bookTurn('search my books for unmixed union', [offline], false).links, [online.url])
  assert.deepEqual(bookCitation(book.title, 'p. 77'), { source: book.title + ' · p. 77' })
  assert.deepEqual(bookCitation('Unknown edition', 'p. 1'), { source: 'Unknown edition · p. 1' })
  assert.equal(selectPassages('union', [{ ...hit, body: text, locations: '[{}]' }]).length, 0)
})

test('hymn ranges and numbered homilies cite the correct print pages in the two facsimiles', async () => {
  const hymns = earlyWorks.find((row) => row.edition.startsWith('Morris 1847'))!
  const rhythms = await openEarlyWork(hymns.id)
  assert.equal(rhythms.length, 80)
  assert.match(rhythms[0].url, /&page=133$/)
  assert.match(rhythms[73].label, /74 · pp\. 342–344$/)
  assert.match(rhythms[74].label, /75 · pp\. 344–346$/)
  assert.match(rhythms[74].url, /&page=371$/)
  assert.match(rhythms[79].url, /&page=387$/)
  const homilies = earlyWorks.find((row) => row.edition.startsWith('Mason 1921'))!
  const pages = await openEarlyWork(homilies.id)
  assert.equal(pages.length, 311)
  assert.match(homilies.author, /Pseudo-Macarius/)
  assert.match(pages[0].url, /\.pdf#page=58$/)
  assert.equal(pages[310].label, 'Homily L · p. 311')
  assert.match(pages[310].url, /\.pdf#page=368$/)
  assert.equal(bookCitation(homilies.title, 'p. 311').url, pages[310].url)
})

test('offline Fathers searches keep terms private, rank a phrase and support cancellation', async () => {
  calls = []
  assert.equal(earlySearchTerm('Search the Fathers for baptism'), 'baptism')
  assert.equal(earlySearchTerm('Find in early Church writings: mercy'), 'mercy')
  assert.equal(earlySearchTerm('ابحث في كتابات الآباء عن grace'), 'grace')
  assert.equal(earlySearchTerm('Search my books for baptism'), undefined)
  assert.deepEqual(await searchEarlyTexts('...'), [])
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(searchEarlyTexts('mercy', controller.signal), { name: 'AbortError' })
  assert.equal(calls.length, 0)
  const hits = await searchEarlyTexts('unmixed UNION')
  const match = hits.find((row) => row.source.includes('Letter 39'))
  assert.ok(match)
  assert.equal(match.index, 2)
  assert.match(match.snippet, /unmixed union/i)
  assert.match(match.url, /&page=296$/)
  assert.equal(calls.length, 8)
})
