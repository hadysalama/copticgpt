// Run manually with Node 24. Normal app builds consume the committed packs.
// With an argument, read the two eBible.org ZIPs from that directory instead.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import JSZip from 'jszip'

// Pin extracted VPL bytes because eBible.org can repackage the same text.
const sources = [
  ['en', 'eng-web', '1bb33b7f94b54c8dc57a38c6f105672c8757339915c5ff52e9db10e852338b21'],
  ['ar', 'arb-vd', 'd4c5f88685286f43d1bbd406883adda836d7ca2a69febe5af7b0d3c2d5841e93'],
]

// eBible.org VPL codes differ from USFM for some books. English and Arabic
// aliases resolve the same book in either edition when the book is present.
const titles = {
  GEN: 'Genesis|التكوين|Ge|Gn|تك',
  EXO: 'Exodus|الخروج|Ex|Exod|خر',
  LEV: 'Leviticus|اللاويين|Lv|Le|لا',
  NUM: 'Numbers|العدد|Num|Nm|Nu|عد',
  DEU: 'Deuteronomy|التثنية|Deut|Dt|تث',
  JOS: 'Joshua|يشوع|Josh|يش',
  JDG: 'Judges|القضاة|Judg|Jgs|قض',
  RUT: 'Ruth|راعوث|Ru|Rth|را',
  '1SA': '1 Samuel|1 صموئيل|1 Sam|1 Sm|1 صم|صموئيل الأول',
  '2SA': '2 Samuel|2 صموئيل|2 Sam|2 Sm|2 صم|صموئيل الثاني',
  '1KI': '1 Kings|1 الملوك|1 Kgs|1 Kin|1 مل|الملوك الأول',
  '2KI': '2 Kings|2 الملوك|2 Kgs|2 Kin|2 مل|الملوك الثاني',
  '1CH': '1 Chronicles|1 أخبار الأيام|1 Chr|1 Chron|1 أخبار|1 أخ|أخبار الأيام الأول',
  '2CH': '2 Chronicles|2 أخبار الأيام|2 Chr|2 Chron|2 أخبار|2 أخ|أخبار الأيام الثاني',
  EZR: 'Ezra|عزرا|عز',
  NEH: 'Nehemiah|نحميا|نح',
  EST: 'Esther|أستير|Esth|Es|أس',
  JOB: 'Job|أيوب|Jb|أي',
  PSA: 'Psalms|المزامير|Psalm|Pss|Ps|Psm|مزمور|المزمور|مز',
  PRO: 'Proverbs|الأمثال|Prov|Pr|Prv|أمثال|أم',
  ECC: 'Ecclesiastes|الجامعة|Eccl|Eccles|Qoh|جا',
  SOL: 'Song of Solomon|نشيد الأنشاد|Song of Songs|Song|SOS|Sng|Canticles|نش',
  ISA: 'Isaiah|إشعياء|Is|أشعياء|إش',
  JER: 'Jeremiah|إرميا|Jerem|Jr|إر',
  LAM: 'Lamentations|مراثي إرميا|مراثي|مرا',
  EZE: 'Ezekiel|حزقيال|Ezek|Ezk|Ez|حز',
  DAN: 'Daniel|دانيال|Dn|دا',
  HOS: 'Hosea|هوشع|هو',
  JOE: 'Joel|يوئيل|Jl|Jol|يؤ',
  AMO: 'Amos|عاموس|Am|عا',
  OBA: 'Obadiah|عوبديا|Obad|Ob|عو',
  JON: 'Jonah|يونان|Jonas|Jnh|يون',
  MIC: 'Micah|ميخا|Mi|مي',
  NAH: 'Nahum|ناحوم|Na|Nam|نا',
  HAB: 'Habakkuk|حبقوق|Hb|حب',
  ZEP: 'Zephaniah|صفنيا|Zeph|Zep|صف',
  HAG: 'Haggai|حجي|Hg|حج',
  ZEC: 'Zechariah|زكريا|Zech|Zc|زك',
  MAL: 'Malachi|ملاخي|Ml|ملا',
  TOB: 'Tobit|طوبيا|Tobias|طو',
  JDT: 'Judith|يهوديت|Jth|يهو',
  ESG: 'Esther (Greek)|أستير اليوناني|Greek Esther|Esther LXX',
  DNG: 'Daniel (Greek)|دانيال اليوناني|Greek Daniel|Daniel LXX',
  WIS: 'Wisdom|الحكمة|Wisdom of Solomon|Wisdom of Salomon|حك',
  SIR: 'Sirach|يشوع بن سيراخ|Ecclesiasticus|Ben Sira|Ecclus|سيراخ|سي',
  BAR: 'Baruch|باروخ|با',
  '1MA': '1 Maccabees|1 مكابيين|1 Mac|1 Macc|1 مك',
  '2MA': '2 Maccabees|2 مكابيين|2 Mac|2 Macc|2 مك',
  '1ES': '1 Esdras|1 أسدراس|1 Esd',
  PRM: 'Prayer of Manasses|صلاة منسى|Prayer of Manasseh|Manasses|Manasseh|Man',
  PSX: 'Psalm 151|مزمور 151|Psalms 151|Ps 151|Psa 151|مز 151|المزمور 151',
  '3MA': '3 Maccabees|3 مكابيين|3 Mac|3 Macc|3 مك',
  '4ES': '2 Esdras|2 أسدراس|2 Esd|2 Es',
  '4MA': '4 Maccabees|4 مكابيين|4 Mac|4 Macc|4 مك',
  MAT: 'Matthew|متى|Matt|Mt|مت',
  MAR: 'Mark|مرقس|Mk|Mrk|Mr|مر',
  LUK: 'Luke|لوقا|Lk|Lu|لو',
  JOH: 'John|يوحنا|Jn|Jhn|Jo|Gospel of John|إنجيل يوحنا|يو',
  ACT: 'Acts|أعمال الرسل|Acts of the Apostles|Ac|أعمال|أع',
  ROM: 'Romans|رومية|Ro|Rm|روما|رو',
  '1CO': '1 Corinthians|1 كورنثوس|1 Cor|1 Corin|1 كو',
  '2CO': '2 Corinthians|2 كورنثوس|2 Cor|2 Corin|2 كو',
  GAL: 'Galatians|غلاطية|Ga|غل',
  EPH: 'Ephesians|أفسس|Ep|أف',
  PHI: 'Philippians|فيلبي|Phil|Php|في',
  COL: 'Colossians|كولوسي|Co|كو',
  '1TH': '1 Thessalonians|1 تسالونيكي|1 Thess|1 Thes|1 تس',
  '2TH': '2 Thessalonians|2 تسالونيكي|2 Thess|2 Thes|2 تس',
  '1TI': '1 Timothy|1 تيموثاوس|1 Tim|1 Tm|1 تي',
  '2TI': '2 Timothy|2 تيموثاوس|2 Tim|2 Tm|2 تي',
  TIT: 'Titus|تيطس|Ti|تي',
  PHM: 'Philemon|فليمون|Phlm|Philem|فل',
  HEB: 'Hebrews|العبرانيين|Hebr|عبرانيين|عب',
  JAM: 'James|يعقوب|Jas|Jm|يع',
  '1PE': '1 Peter|1 بطرس|1 Pet|1 Pt|1 بط|بطرس الأولى',
  '2PE': '2 Peter|2 بطرس|2 Pet|2 Pt|2 بط|بطرس الثانية',
  '1JO': '1 John|1 يوحنا|1 Jn|1 Jhn|1 يو|يوحنا الأولى|رسالة يوحنا الأولى',
  '2JO': '2 John|2 يوحنا|2 Jn|2 Jhn|2 يو|يوحنا الثانية|رسالة يوحنا الثانية',
  '3JO': '3 John|3 يوحنا|3 Jn|3 Jhn|3 يو|يوحنا الثالثة|رسالة يوحنا الثالثة',
  JUD: 'Jude|يهوذا|Jd|يه',
  REV: 'Revelation|الرؤيا|Revelations|Apocalypse|Rv|رؤيا|رؤيا يوحنا|رؤ',
}

async function prepare([language, id, checksum]) {
  const filename = id + '_vpl.zip'
  const source = 'https://ebible.org/Scriptures/' + filename
  let archive
  if (process.argv[2]) {
    archive = await readFile(join(process.argv[2], filename))
  } else {
    const response = await fetch(source, { signal: AbortSignal.timeout(60_000) })
    if (!response.ok) throw Error(`Cannot download ${filename} (HTTP ${response.status}).`)
    archive = await response.arrayBuffer()
  }
  const zip = await JSZip.loadAsync(archive)
  const bytes = await zip.file(id + '_vpl.txt').async('nodebuffer')
  const hash = createHash('sha256').update(bytes).digest('hex')
  if (hash !== checksum)
    throw Error(`Review the new ${id} text and license before updating the pin (${hash}).`)

  const books = new Map()
  let count = 0
  for (const line of bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)) {
    if (!line) continue
    const match = /^([A-Z0-9]{3}) ([1-9]\d*):([1-9]\d*) (.*)$/u.exec(line)
    if (!match || !titles[match[1]]) throw Error('Unrecognized VPL line or book.')
    const [, code, chapter, verse, text] = match
    if (!books.has(code)) {
      const aliases = titles[code].split('|')
      books.set(code, { code, name: aliases[language === 'ar' ? 1 : 0], aliases, chapters: [] })
    }
    // Sparse chapters must retain the publisher's verse numbers.
    const verses = (books.get(code).chapters[Number(chapter) - 1] ??= [])
    const index = Number(verse) - 1
    if (index in verses) throw Error(`Duplicate ${code} ${chapter}:${verse}`)
    verses[index] = text || null
    if (text) count++
  }
  const pack = gzipSync(JSON.stringify({ language, source, books: [...books.values()] }), { level: 9 })
  console.log(`${id}: ${books.size} books, ${count} nonempty verses, ${pack.length} bytes`)
  return [language, pack]
}

const output = new URL('../web/public/bible/', import.meta.url)
const packs = await Promise.all(sources.map(prepare))
await mkdir(output, { recursive: true })
for (const [lang, bytes] of packs) await writeFile(new URL(lang + '.json.gz', output), bytes)
