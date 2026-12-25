import assert from 'node:assert/strict'
import { test } from 'node:test'
import index from '../epignosis/synaxarium.json' with { type: 'json' }
import {
  agpeyaHours,
  calendarAnswer,
  copticToGregorian,
  gregorianToCoptic,
  localDay,
  synaxariumTopic,
} from '../web/src/offlineCalendarTools.ts'
import { dayTopics } from '../web/src/synaxariumTopics.ts'

test('Gregorian and Coptic conversions work in both directions, including post-2100 drift', () => {
  const dates: [string, number, number, number][] = [
    ['0284-08-29', 1, 1, 1],
    ['1582-10-15', 1299, 2, 8],
    ['2023-09-11', 1739, 13, 6],
    ['2023-09-12', 1740, 1, 1],
    ['2024-01-07', 1740, 4, 28],
    ['2024-09-11', 1741, 1, 1],
    ['2026-12-25', 1743, 4, 16],
    ['2027-01-07', 1743, 4, 29],
    ['2027-09-11', 1743, 13, 6],
    ['2100-09-12', 1817, 1, 1],
    ['9999-12-31', 9716, 2, 21],
  ]
  for (const [iso, year, month, day] of dates) {
    assert.deepEqual(gregorianToCoptic(iso), { year, month, day }, iso)
    assert.equal(copticToGregorian({ year, month, day }), iso)
  }
})

test('all days of a four-year cycle agree with ICU and have a round trip', () => {
  const calendar = new Intl.DateTimeFormat('en-GB-u-ca-coptic', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  })
  for (let i = 0; i < 1461; i++) {
    const date = new Date(Date.UTC(2024, 8, 11 + i))
    const iso = date.toISOString().slice(0, 10)
    const { year, month, day } = Object.fromEntries(
      calendar.formatToParts(date).map((p) => [p.type, Number(p.value)]),
    )
    assert.deepEqual(gregorianToCoptic(iso), { year, month, day }, iso)
    assert.equal(copticToGregorian({ year, month, day }), iso)
  }
})

test('invalid calendar dates never roll forward', () => {
  for (const iso of [
    '0284-08-28',
    '2026-02-29',
    '2027-13-01',
    '2026-02-31',
    '2027-01-07Z',
    '2027/01/07',
    '',
  ]) {
    assert.equal(gregorianToCoptic(iso), undefined)
  }
  for (const [year, month, day] of [
    [1741, 13, 6],
    [1743, 13, 7],
    [1743, 14, 1],
    [1743, 1, 31],
    [1743, 0, 1],
    [0, 1, 1],
    [1, 2.5, 1],
    [1, 1, 0],
    [9716, 2, 22],
  ]) {
    assert.equal(copticToGregorian({ year, month, day }), undefined)
  }
})

test('local dates and relative dates use civil midnight, including daylight saving weekends', () => {
  for (const hour of [0, 23]) {
    const late = new Date(2026, 11, 31, hour, 58)
    assert.equal(localDay(late), '2026-12-31')
    assert.match(calendarAnswer('Coptic date tomorrow', late)!.answer, /2027-01-01/)
    assert.match(calendarAnswer('تاريخ اليوم القبطي', late)!.answer, /2026-12-31/)
    assert.equal(localDay(new Date(2026, 2, 8, hour, 58), 1), '2026-03-09')
    assert.equal(localDay(new Date(2026, 10, 1, hour, 58), -1), '2026-10-31')
  }
})

test('the topic index covers 366 fixed dates and matches the indexed page spans', () => {
  assert.equal(dayTopics.length, 366)
  index.days.forEach((parts, i) => {
    const start = parts[0][2]
    const end = parts.at(-1)![2]
    const [topic, pages] = dayTopics[i]
    assert.ok(topic && topic.length < 65)
    assert.equal(pages, start === end ? String(start) : start + '–' + end)
  })
  assert.match(synaxariumTopic({ year: 1743, month: 5, day: 22 }).topic, /Anthony/)
  assert.match(synaxariumTopic({ year: 1743, month: 8, day: 30 }).topic, /Mark/)
})

test('offline dates and Synaxarium questions match in English and Arabic', () => {
  const today = new Date(2027, 0, 7, 0, 10)
  for (const question of [
    "What is today's Coptic date?",
    'What is the Coptic date today?',
    'Convert 2027-01-07 to the Coptic calendar',
    'Gregorian date for 29 Kiahk 1743 AM',
    'Coptic date for January 7, 2027',
    'Convert the 29th of Kiahk 1743',
    'ما هو التاريخ القبطي اليوم؟',
    'تاريخ ٢٩ كيهك ١٧٤٣ بالميلادي',
    'حول ٧ يناير ٢٠٢٧ الى التاريخ القبطي',
  ]) {
    const turn = calendarAnswer(question, today)
    assert.equal(turn?.kind, 'Offline', question)
    assert.match(turn!.answer, /29 (Kiahk|كيهك) 1743.*2027-01-07/, question)
    assert.equal(turn?.sources.length, 1)
  }
  for (const question of [
    'سنكسار اليوم',
    'سنكسار ٢٩ كيهك',
    'Which saints are commemorated today?',
    'Synaxarium for 2027-01-07',
  ]) {
    const turn = calendarAnswer(question, today)
    assert.match(turn!.answer, /Nativity of Christ/, question)
    assert.equal(turn?.sources.length, 2)
    assert.equal(turn?.links?.[1], 'https://copticchurch.net/synaxarium/4_29')
  }
})

test('Agpeya hour requests are specific and bilingual', () => {
  assert.equal(agpeyaHours.length, 7)
  assert.match(calendarAnswer('When do we pray the Sixth Hour?')!.answer, /noon/)
  assert.match(calendarAnswer('When is the Midnight Prayer?')!.answer, /watches/)
  assert.match(calendarAnswer('متى نصلي الساعة السادسة؟')!.answer, /الظهر/)
})

test('doctrine, general prayer, invalid dates and unrelated words stay with the normal answer path', () => {
  for (const q of [
    'Why is the Coptic calendar important today?',
    'What is the Synaxarium?',
    'What is the Coptic calendar?',
    'What does the Sixth Hour mean?',
    'How do I pray the Agpeya?',
    'Explain Matthew 5:16 today',
    'What is the significance of 29 Kiahk?',
    'What is the Sixth Hour prayer?',
    'Synaxarium for 2025-02-29',
    'Coptic date for 31 April 2026',
    'Synaxarium 6 El-Nasi 1740',
    'Synaxarium 02/03/2027',
    'ما هو السنكسار؟',
    'اشرح صلاة الساعة السادسة',
    'من هو القديس مرقس؟',
    'calendar today and tomorrow',
  ]) {
    assert.equal(calendarAnswer(q), undefined, q)
  }
})
