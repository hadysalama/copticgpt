import { confessionSupport, localAnswer, type Turn } from '../web/src/library.ts'
import { modernSelection } from '../web/src/commentary.ts'
import { parseVerse } from './verses.ts'
import type { Passage } from './pinecone.ts'

// Handwritten study material for use even if the model is unavailable.
// Only attach a reading to the exact verse. Related results from the index
// are distinct from the editions actually used to write the study notes.
const notes = new Map([
  [
    '1John.5.16',
    [
      {
        source: 'Clement of Alexandria · Stromata, Book II',
        url: 'https://www.newadvent.org/fathers/02102.htm',
        ar: 'يقرأ إكليمنضس السكندري الآيتين ١٦ و١٧ معًا، ويستدلّ من تمييز يوحنا بين الخطايا على أنها تتفاوت في جسامتها مع أن كل ظلم خطية.',
        en: 'Clement of Alexandria uses this verse to show that sins can differ in gravity. John asks the reader to pray for a brother who has fallen.',
      },
      {
        source: 'Augustine of Hippo · On the Sermon on the Mount, Book I, §73',
        url: 'https://www.newadvent.org/fathers/16011.htm',
        ar: 'يرى أغسطينوس أن الحسد قد يدفع المسيحي إلى مهاجمة جماعة المؤمنين ومقاومة النعمة التي صالحته مع الله. ويميّز بين هذا العداء والتقصير عن ضعف في حق أخ ما زال يحبه.',
        en: 'Augustine suggests that a person can fail a brother through weakness while still loving him. He sees a graver danger in someone who has received grace and then deliberately attacks the fellowship of believers out of envy.',
      },
      {
        source: 'Ambrose of Milan · Concerning Repentance, Book I, §§45–46, 59',
        url: 'https://www.newadvent.org/fathers/34061.htm',
        ar: 'يرى أمبروسيوس أن كلام يوحنا يترك مجالًا للصلاة حتى من أجل من ارتكبوا خطايا جسيمة، ويستشهد بشفاعة موسى من أجل شعبه.',
        en: 'Ambrose asks whether John forbids intercession in every grave case. He finds room for prayer and repentance, and cautions against abandoning the person who has sinned.',
      },
      {
        source: 'Tertullian · On Modesty, chapter 2',
        url: 'https://www.newadvent.org/fathers/0407.htm',
        ar: 'يتخذ ترتليانوس موقفًا أكثر تشددًا في كتابه عن العفة، فيربط فاعلية الصلاة من أجل الخاطئ بإمكان غفران خطيته.',
        en: 'Tertullian takes a stricter position in this work. He connects the distinction about prayer to which sins he considers remissible. His position differs from the pastoral approach Ambrose defends.',
      },
    ],
  ],
])
export function commentaryReadings(question: string, replyLanguage = '') {
  const verse = parseVerse(question)
  const early = verse && notes.get(verse.key)
  if (!verse || !early) return []
  const { notes: modern, includeFathers } = modernSelection(question, verse.key)
  const wantsCommentary =
    /\b(?:ecfs?|fathers?|commentar(?:y|ies)|explain|meaning|patristic\w*|interpret\w*)\b|ال[اآ]باء|تفسير|تفاسير|اشرح|معن[ىي]/iu.test(
      question,
    )
  const ar = replyLanguage ? replyLanguage === 'ar' : /\p{Script=Arabic}/u.test(question)
  return [...(includeFathers && wantsCommentary ? early : []), ...modern].map((e) => ({
    source: e.source,
    url: e.url,
    text: e[ar ? 'ar' : 'en'],
  }))
}

// An immediate, editorially reviewed alternative for a long research request.
// The preview must be an exact match. A keyword overlap alone is insufficient.
export function readyGuide(question: string, replyLanguage = '') {
  if (replyLanguage && !['en', 'ar'].includes(replyLanguage)) return
  if (!commentaryReadings(question, replyLanguage).length) return
  const guide = reading(question, [], false, replyLanguage)
  return guide?.kind === 'Guide' && guide.sources.length ? guide : undefined
}

export function reading(
  question: string,
  passages: Passage[],
  direct: boolean,
  replyLanguage = '',
): Turn | undefined {
  const support = confessionSupport(question, replyLanguage)
  if (support) return support
  const verse = parseVerse(question)
  if (verse && notes.has(verse.key)) {
    const entries = commentaryReadings(question, replyLanguage)
    if (!entries.length) return
    const related = passages.filter(
      (p) => !entries.some((e) => p.source.split(' · ')[0] === e.source.split(' · ')[0]),
    )
    const ar = replyLanguage ? replyLanguage === 'ar' : /\p{Script=Arabic}/u.test(question)
    const lead = ar
      ? 'كيف نصلّي من أجل أخٍ سقط في الخطية؟ هذه قراءات مختارة لرسالة يوحنا الأولى ٥:١٦.'
      : 'How can we pray for someone who has fallen into sin? Here is a selection of readings on ' +
        verse.label +
        '.'
    const more = ar
      ? 'تظهر أدناه أيضًا إحالات من المكتبة تحتاج صلتها بالآية إلى مراجعة.'
      : 'The library also found related passages below. Their relevance to this verse needs checking.'
    return {
      kind: 'Guide',
      question,
      answer: [
        lead,
        ...entries.map((e, i) => e.text + ' [' + (i + 1) + ']'),
        ...(related.length ? [more] : []),
      ].join('\n\n'),
      sources: [...entries.map((e) => e.source), ...related.map((p) => p.source)],
      links: [...entries.map((e) => e.url), ...related.map((p) => p.url ?? null)],
    }
  }
  if (direct) return
  const guide = localAnswer(question)
  if (
    guide.kind === 'Guide' &&
    (verse || guide.question.toLowerCase() === question.trim().toLowerCase() || !passages.length)
  )
    return guide
}
