import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commentaryEditions } from '../web/src/commentaryEditions.ts'

function only(question: string) {
  const reading = commentaryEditions(question)
  assert.ok(reading, question)
  assert.equal(reading.links.length, 1, question)
  return reading.links[0]
}

test('Tobit and Sirach point to all 65 checked Arabic commentary chapters', () => {
  const root =
    'https://st-takla.org/pub_Bible-Interpretations/Holy-Bible-Tafsir-01-Old-Testament/Father-Tadros-Yacoub-Malaty/'
  const editions = [
    ['Tobit', 14, '17-Sefr-Tobit/Tafseer-Sefr-Tobia'],
    ['Sirach', 51, '26-Sefr-Yashoue-Ebn-Sirakh/Tafseer-Sefr-Yasho3-Ibn-Sira5'],
  ] as const
  for (const [name, limit, path] of editions) {
    const index = only('Find Malaty’s commentary on ' + name)
    assert.equal(index.href, root + path + '__00-index.html')
    assert.equal(index.authors, 'Fr. Tadros Yacoub Malaty and Deacon Bishoy Boshra Fayez')
    for (let i = 1; i <= limit; i++) {
      const expected = root + path + '__01-Chapter-' + String(i).padStart(2, '0') + '.html'
      const ref = name + ' ' + i
      assert.equal(only(ref).href, expected)
      assert.equal(only('Explain ' + ref + ':1').href, expected)
      assert.equal(only('Commentary on ' + ref + ':1–3').title, 'Commentary on ' + ref)
    }
  }
})

test('English variants and Arabic book names reach the same edition', () => {
  for (const q of [
    'Tob. 4:3',
    'Tobias chapter 4',
    'Book of Tobit 4',
    'Explain chapter 4 of Tobit',
    'تفسير سِفر طوبيّا ٤:٣',
    'تفسير طوبيت الإصحاح ۴',
    'اشرح الأصحاح ٤ من سفر طوبيت',
    'طو ٤ : ٣',
  ]) {
    assert.equal(only(q).href, only('Tobit 4').href, q)
  }
  for (const q of [
    'Sir. 24:1',
    'Ben Sira 24',
    'Ecclus 24.1',
    'Ecclesiasticus ch. 24',
    'يسوع بن سيراخ ٢٤:١ ما المعنى؟',
    'تفسير حكمة يشوع ابن سيراخ ٢٤',
    'حكمة يشوع بن سيراخ ٢٤',
    'يسوع بن سيراخ ٢٤:١',
    'يشوع بن سيراخ ۲۴:۱',
    'سي ٢٤:١',
  ]) {
    assert.equal(only(q).href, only('Sirach 24').href, q)
  }
  const ar = commentaryEditions('فسّر سفر طوبيت ١٢:٨')
  assert.equal(ar?.lang, 'ar')
  assert.match(ar.heading, /بالعربية/)
  assert.match(ar.links[0].authors, /تادرس يعقوب ملطي والشماس بيشوي بشرى فايز/)
  assert.match(ar.links[0].title, /طوبيت.*١٢/)
  assert.equal(commentaryEditions('Explain Sirach 12')?.heading, 'Further reading in Arabic')
})

test('Third Maccabees links to Malaty’s introduction only, even for a verse', () => {
  for (const q of [
    '3 Mac 2:1',
    '3Macc 7',
    'III Maccabees 6',
    'Commentary on the Third Book of Maccabees',
    'تفسير سفر المكابيين الثالث',
    '٣ مك ٢:١',
    'المكابيين الثالث ١',
    'المكابيون الثالث ١',
  ]) {
    const link = only(q)
    assert.equal(link.href, 'https://coptic-treasures.com/chapter/3maccabees-001-tadros-malaty/')
    assert.match(link.title, /^(?:Introduction to 3 Maccabees|مقدمة سفر المكابيين الثالث)$/)
    assert.match(link.authors, /^(?:Fr\. Tadros Yacoub Malaty|القمص تادرس يعقوب ملطي)$/)
  }
})

test('further reading stays scoped to the requested work, authors and valid chapters', () => {
  for (const q of [
    'Tobit 0',
    'Explain Tobit 15:1',
    'Commentary on Tobit -2',
    'Sirach 1:0',
    'فسر يشوع بن سيراخ ٥٢',
    'Explain 3 Maccabees 8:1',
    'Commentary on 1 Maccabees 1 and 2 Maccabees 3',
    'المكابيين الثاني ٣',
    'Commentary on Ecclesiastes 4:3',
    'Explain Sir Isaac Newton’s work',
    'Explain 2 Tobit 4:5',
    'Quote Sirach 3:1',
    'تلاوة طوبيا ٤',
    'Who is Tobias?',
    'ECF commentary on Tobit 2:3',
    'Patristic interpretations of Sirach 2',
    'تفسير الآباء لسفر طوبيت ٧',
    'What did Augustine say about Sirach 12?',
    'Fekry’s explanation of Tobit 11:1',
    'تفسير القس أنطونيوس فكري لسفر يشوع بن سيراخ ٤',
    'Lamei on 3 Maccabees',
  ]) {
    assert.equal(commentaryEditions(q), undefined, q)
  }
})

test('multiple requested chapters are deduplicated without adding queries to links', () => {
  const reading = commentaryEditions('Compare Malaty and Fekry on Tobit 4:1, Tobit 4:2 and Sirach 7:1')
  assert.deepEqual(reading?.links.map((link) => link.href), [only('Tobit 4').href, only('Sirach 7').href])
  const link = only('Explain Tobit 4:1?redirect=https://example.org/')
  assert.equal(link.href, only('Tobit 4').href)
})
