import { modernSelection } from './commentary.ts'
import { bundledRuntime } from './modelAssets.ts'

// The CCEL references may occur in a footnote. A page citation alone does
// not imply that the writer expounded the verse or endorsed a particular view.
type Reference = { verse: string; source: string; url?: string }
type Index = {
  books: Record<string, [names: string[], chapterLengths: number[]]>
  works: string[]
  sections: [work: number, section: string][]
  refs: Record<string, number[]>
}
type Finder = { data: Index; aliases: Map<string, string> }
let pending: Promise<Finder> | undefined

function folded(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{M}\p{Cf}ـ]+/gu, '')
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .replace(/\b(first|1st|i)\s+/g, '1 ')
    .replace(/\b(second|2nd|ii)\s+/g, '2 ')
    .replace(/\b(third|3rd|iii)\s+/g, '3 ')
}

function bookKey(name: string) {
  return name.replace(/[.\s()]/g, '')
}

async function load(): Promise<Finder> {
  const response = await fetch(bundledRuntime ? '/bible/fathers.json' : '/bible/fathers.json.gz', {
    mode: 'same-origin',
    redirect: 'error',
  })
  if (!response.ok) throw Error('Could not open the offline patristic references.')
  const bytes = new Uint8Array(await response.arrayBuffer())
  // fetch may have already decoded the file on hosts using Content-Encoding.
  const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? (await import('fflate')).gunzipSync(bytes) : bytes
  const data: Index = JSON.parse(new TextDecoder().decode(raw))
  if (!data?.books || !data.refs || !data.sections?.length || !data.works?.length) {
    throw Error('Invalid offline patristic index.')
  }
  const aliases = new Map<string, string>()
  for (const [code, [names]] of Object.entries(data.books)) {
    for (const name of [code, ...names]) aliases.set(bookKey(folded(name)), code)
  }
  return { data, aliases }
}

function address(section: string) {
  const match = /^(anf0[1-9]|npnf[12](?:0[1-9]|1[0-4]))(?:\.[a-zA-Z0-9_]+)+$/.exec(section)
  return match ? 'https://ccel.org/ccel/schaff/' + match[1] + '/' + section + '.html' : undefined
}

/** Ranked public references, in CCEL's verse numbering. No book text or remote search. */
export async function offlineFathers(reference: string): Promise<Reference[]> {
  if (reference.length > 180) return []
  const match = /^(.+?)\s*(\d{1,3})(?:\s*[:.：]\s*(\d{1,3})(?:\s*[-–—−]\s*(\d{1,3}))?)?$/u.exec(
    folded(reference).trim(),
  )
  if (!match) return []
  pending ??= load().catch((error) => {
    pending = undefined
    throw error
  })
  const { data, aliases } = await pending
  const code = aliases.get(bookKey(match[1]))
  if (!code) return []
  const [[name], chapters] = data.books[code]
  const chapter = Number(match[2])
  const count = chapters[chapter - 1]
  const first = Number(match[3] ?? 1)
  const last = Number(match[4] ?? match[3] ?? count)
  if (!count || first < 1 || first > last || last > count) return []
  const found: Reference[] = []
  for (let number = first; number <= last; number++) {
    const verse = name + ' ' + chapter + ':' + number
    const pairs = data.refs[code + '.' + chapter + '.' + number] ?? []
    for (let i = 0; i < pairs.length; i += 2) {
      const [work, section] = data.sections[pairs[i]]
      const source = data.works[work] + ' · p. ' + pairs[i + 1]
      found.push({ verse, source, url: address(section) })
    }
  }
  return found
}

// Resolve the exact book and verse in the edition before selecting notes.
// The standalone Fathers tab remains confined to patristic sources.
export async function offlineCommentaries(question: string, reference: string) {
  const rows = await offlineFathers(reference)
  const first = rows[0]?.verse
  if (!first || rows.some((r) => r.verse !== first)) return { fathers: rows, modern: [] }
  const { notes, includeFathers } = modernSelection(question, first)
  return { fathers: includeFathers ? rows : [], modern: notes }
}

// Original summaries for individually checked passages only. The linked page
// is the source for the explanation. Other entries remain references only.
const notes: [section: string, en: string, ar: string][] = [
  [
    'npnf106.v.ii.xxii',
    'Augustine suggests that envy can lead a Christian to attack the community and the grace that reconciled them to God. He distinguishes that hostility from failing a fellow Christian through weakness while still loving them.',
    'يرى أغسطينوس أن الحسد قد يدفع المسيحي إلى مهاجمة جماعة المؤمنين ومقاومة النعمة التي صالحته مع الله. ويميّز بين هذا العداء والتقصير عن ضعف في حق أخ ما زال يحبه.',
  ],
  [
    'npnf210.iv.vi.ii.x',
    'Ambrose argues that John leaves room for prayer even for people who have sinned gravely. He points to the example of Moses interceding for his people.',
    'يرى أمبروسيوس أن كلام يوحنا يترك مجالًا للصلاة حتى من أجل من ارتكبوا خطايا جسيمة، ويستشهد بشفاعة موسى من أجل شعبه.',
  ],
  [
    'npnf211.iv.v.ii.ix',
    'In Cassian’s account, Abba Chaeremon distinguishes holding on to grave sin from the everyday failings that even faithful Christians must acknowledge. He reads this verse alongside 1 John 1:8–10.',
    'ينقل يوحنا كاسيان عن الأب شيريمون تمييزه بين التمسك بخطية مميتة والعثرات اليومية التي يعترف بها حتى المؤمنون الأمناء. ويقرأ الآية في ضوء رسالة يوحنا الأولى ١:٨–١٠.',
  ],
  [
    'anf02.vi.iv.ii.xv',
    'Clement of Alexandria reads verses 16 and 17 together. He uses John’s distinction to explain how sins can differ in gravity while all wrongdoing still counts as sin.',
    'يقرأ إكليمنضس السكندري الآيتين ١٦ و١٧ معًا، ويستدلّ من تمييز يوحنا بين الخطايا على أنها تتفاوت في جسامتها مع أن كل ظلم خطية.',
  ],
  [
    'anf04.iii.viii.ii',
    'Tertullian takes a stricter view in On Modesty. He connects the efficacy of intercession with whether a sin can be forgiven.',
    'يتخذ ترتليانوس موقفًا أكثر تشددًا في كتابه عن العفة، فيربط فاعلية الصلاة من أجل الخاطئ بإمكان غفران خطيته.',
  ],
]

export function offlineFatherExplanation(
  row: { verse: string; url?: string },
  language: 'en' | 'ar' = 'en',
): string | undefined {
  if (row.verse !== '1 John 5:16' || !row.url) return
  return notes.find(([section]) => address(section) === row.url)?.[language === 'ar' ? 2 : 1]
}
