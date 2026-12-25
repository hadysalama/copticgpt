import { localAnswer, type Turn } from '../web/src/library.ts'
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
        note: 'Clement of Alexandria uses this verse to show that sins can differ in gravity. John asks the reader to pray for a brother who has fallen.',
      },
      {
        source: 'Augustine of Hippo · On the Sermon on the Mount, Book I, §73',
        url: 'https://www.newadvent.org/fathers/16011.htm',
        note: 'Augustine suggests that a person can fail a brother through weakness while still loving him. He sees a graver danger in someone who has received grace and then deliberately attacks the fellowship of believers out of envy.',
      },
      {
        source: 'Ambrose of Milan · Concerning Repentance, Book I, §§45–46, 59',
        url: 'https://www.newadvent.org/fathers/34061.htm',
        note: 'Ambrose asks whether John forbids intercession in every grave case. He finds room for prayer and repentance, and cautions against abandoning the person who has sinned.',
      },
      {
        source: 'Tertullian · On Modesty, chapter 2',
        url: 'https://www.newadvent.org/fathers/0407.htm',
        note: 'Tertullian takes a stricter position in this work. He connects the distinction about prayer to which sins he considers remissible. His position differs from the pastoral approach Ambrose defends.',
      },
    ],
  ],
])
export function reading(question: string, passages: Passage[], direct: boolean): Turn | undefined {
  if (
    direct &&
    /\b(?:confessors?|fathers? of confessions?|spiritual father)\b/i.test(question) &&
    /\b(?:leave|chang\w*|switch\w*|hurt\w*|harsh|rude|mean|dismiss\w*|uncomfortable|unsafe|another|different|unkind)\b/i.test(
      question,
    )
  ) {
    return {
      kind: 'Guide',
      question,
      answer:
        'It hurts to feel dismissed when you’re asking for spiritual guidance. You can speak privately with another priest you trust about changing your father of confession. You don’t need to share the details of your confession to ask for help.\n\nYou might say, “Abouna, I’m finding it hard to speak openly in confession. Could you help me understand how to make a change?”\n\nThe Southern US Diocese names several options when the relationship is strained, including seeking another confessor or asking the bishop for guidance. If speaking to your current priest feels unsafe, seek help from someone else first. [1]',
      sources: ['Coptic Orthodox Diocese of the Southern United States · Confession and spiritual guidance'],
      links: ['https://qa.suscopts.org/index.php?catid=83&qid=1339'],
    }
  }
  const verse = parseVerse(question)
  const entries = verse && notes.get(verse.key)
  if (
    entries &&
    /\b(?:ecfs?|fathers?|commentar(?:y|ies)|explain|meaning|patristic|interpret\w*)\b/i.test(question)
  ) {
    const related = passages.filter(
      (p) => !entries.some((e) => p.source.split(' · ')[0] === e.source.split(' · ')[0]),
    )
    return {
      kind: 'Guide',
      question,
      answer:
        'These four early readings of ' +
        verse.label +
        ' cover the seriousness of sin and how to pray for someone who has fallen. They are a selection.\n\n' +
        entries.map((e, i) => e.note + ' [' + (i + 1) + ']').join('\n\n') +
        (related.length
          ? '\n\nThe library also found related passages below. Their relevance to this verse needs checking.'
          : ''),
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
