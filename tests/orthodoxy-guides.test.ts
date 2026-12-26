import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { guides, localAnswer, sourceLink } from '../web/src/library.ts'
import { lookupBible } from '../web/src/offlineBible.ts'
import { orthodoxyChapters, orthodoxyGuides, orthodoxyReadings } from '../web/src/orthodoxyGuides.ts'

test('the reading plan preserves the original 30 lessons in order and covers every supplement once', () => {
  const original = [
    'revelation god trinity creation human-person fall',
    'incarnation christology cross resurrection sacramental-life baptism',
    'chrismation eucharist confession baptism-discernment church tradition',
    'scripture councils mary saints icons prayer',
    'fasting spiritual-warfare salvation last-things daily-life history',
  ]
  assert.deepEqual(
    orthodoxyChapters.slice(0, original.length).map((chapter) => chapter.ids),
    original.map((row) => row.split(' ').map((slug) => 'wico-' + slug)),
  )
  const ids = orthodoxyChapters.flatMap((chapter) => chapter.ids)
  assert.deepEqual(
    ids,
    orthodoxyGuides.map((guide) => guide.id),
  )
  assert.equal(new Set(ids).size, 48)
  assert.equal(new Set(guides.map((guide) => guide.id)).size, guides.length)
  assert.equal(new Set(orthodoxyGuides.map((guide) => guide.source)).size, ids.length)
  assert.deepEqual([...orthodoxyReadings.keys()], ids)
})

test('each guide opens its own answer, with a safe section link and a distinct reflection and practice', () => {
  const targets = new Set<string>()
  for (const guide of orthodoxyGuides) {
    const turn = localAnswer(guide.question)
    assert.equal(turn.kind, 'Guide', guide.id)
    assert.equal(turn.answer, guide.answer, guide.id)
    assert.deepEqual(turn.sources, [guide.source])
    assert.match(guide.source, /^What is Coptic Orthodoxy\? · .+/)
    const url = sourceLink(turn, 0)
    assert.ok(url)
    assert.equal(url.origin, 'https://whatiscopticorthodoxy.vercel.app')
    assert.equal(url.pathname, '/')
    assert.equal(url.search, '')
    assert.match(url.hash, /^#(topic-[a-z-]+|history|places|questions|start|visit|sacraments)$/)
    targets.add(url.hash)
    const [answer, reflection, practice] = guide.answer.split('\n\n')
    assert.ok(answer.trim() && reflection.trim() && practice.trim(), guide.id)
    assert.ok(reflection.startsWith('Read ' + orthodoxyReadings.get(guide.id) + '. '), guide.id)
    assert.match(reflection, /\?/, guide.id)
    assert.ok(!turn.related?.includes(guide.id))
  }
  assert.equal([...targets].filter((hash) => hash.startsWith('#topic-')).length, 25)
})

test('all seven Holy Mysteries have individual guides in addition to the overview', () => {
  const sacraments = orthodoxyGuides.filter((g) => g.href?.endsWith('#sacraments'))
  assert.deepEqual(
    sacraments.map((g) => g.id),
    ['baptism', 'chrismation', 'eucharist', 'confession', 'priesthood', 'matrimony', 'unction'].map(
      (name) => 'wico-' + name,
    ),
  )
  assert.ok(orthodoxyGuides.some((g) => g.id === 'wico-sacramental-life'))
})

test('every primary reading opens in English and Arabic and all New Testament readings open in Coptic', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    assert.match(path, /^\/bible\/(en|ar|cop)\.json\.gz$/)
    return new Response(await readFile(new URL('../web/public' + path, import.meta.url)))
  })
  for (const [id, reference] of orthodoxyReadings) {
    const [first, last = first] = reference.split(':')[1].split('–').map(Number)
    for (const language of ['en', 'ar', 'cop'] as const) {
      const verses = await lookupBible(reference, language)
      const label = id + ' · ' + reference + ' · ' + language
      if (language === 'cop' && /^(?:Genesis|Psalm|Isaiah) /.test(reference)) {
        assert.deepEqual(verses, [], label)
        continue
      }
      assert.equal(verses.length, last - first + 1, label)
      assert.equal(verses[0].verse, first, label)
      assert.equal(verses.at(-1)?.verse, last, label)
      assert.ok(
        verses.every((row) => row.language === language && row.text.trim()),
        label,
      )
    }
  }
})
