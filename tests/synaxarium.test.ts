import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayReadings, synaxariumDay } from '../epignosis/synaxarium.ts'
import { chunks, extract } from '../scripts/documents.ts'
import { groupPassages } from '../scripts/groups.ts'

test('Synaxarium accepts UTC dates, Gregorian and Coptic expressions and Arabic numerals', () => {
  const jan7 = synaxariumDay('Synaxarium for January 7, 2027')
  assert.equal(jan7?.label, '29 Kiahk')
  assert.deepEqual(jan7, synaxariumDay('Synaxarium for 29 Kiahk'))
  assert.deepEqual(jan7, synaxariumDay('Synaxarium for 2027-01-07'))
  assert.deepEqual(jan7, synaxariumDay('سنكسار ٧ يناير ٢٠٢٧'))
  assert.deepEqual(jan7, synaxariumDay('سنكسار ٢٩ كيهك'))
  assert.deepEqual(jan7, synaxariumDay('Which saints are commemorated today?', new Date('2027-01-06T20:00-05:00')))
  assert.equal(synaxariumDay('Synaxarium on September 11, 2023')?.label, '6 El-Nasi')
  assert.equal(synaxariumDay('Synaxarium on September 12, 2023')?.label, '1 Tout')
  for (const q of ['What is the Synaxarium?', 'Today’s gospel', 'Synaxarium February 29, 2027',
    'Synaxarium 31 Kiahk', 'Synaxarium 7 El-Nasi', 'Synaxarium 6 El-Nasi 1742']) {
    assert.equal(synaxariumDay(q), undefined)
  }
})

test('All 366 days use real source groups without leaking adjacent commemorations', async () => {
  const title = 'Coptic Synaxarium'
  const pages = await extract('skills/copticgpt/references/coptic-synexarium.txt')
  const groups = groupPassages(title, chunks(title, pages))
  const docs = Object.fromEntries(groups.map((g) => [g._id, g]))
  const labels = new Set<string>()
  for (let i = 0; i < 366; i++) {
    const now = new Date(Date.UTC(2022, 8, 11 + i))
    const day = synaxariumDay('Which saints are commemorated today?', now)!
    labels.add(day.label)
    const result = dayReadings(day, docs)
    assert.equal(result.length, new Set(day.entries.map(([, page]) => page)).size, day.label)
    const text = result.map((p) => p.text).join(' ')
    assert.match(text, /^The /, day.label)
    const headings = text.match(
      /The (?:[A-Za-z-]+ ){1,2}(?:[Dd]ay(?:33)? [oO]f (?:[Tt]he )?Bles|Of The Blessed Month)|The Blessed Month [Oo]f/g,
    )
    assert.equal(headings?.length, 1, day.label)
    assert.ok(day.entries.every(([id]) => docs[id]))
  }
  assert.equal(labels.size, 366)
  const nativity = synaxariumDay('Synaxarium for 29 Kiahk')!
  assert.deepEqual(dayReadings(nativity, {}), [])
  const readings = dayReadings(nativity, docs)
  assert.deepEqual(readings.map((r) => r.source), ['Coptic Synaxarium · p. 162', 'Coptic Synaxarium · p. 163'])
  assert.match(readings[0].text, /nativity/i)
})
