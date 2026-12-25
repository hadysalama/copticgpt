// Only the study notes and their public source links belong in the client.
import { orthodoxyGuides } from './orthodoxyGuides.ts'
import { pastoralIntent } from './pastoral.ts'
export interface Guide {
  id: string
  topic: string
  question: string
  terms: string
  answer: string
  source: string
  href?: string
}
const hours = 'https://copticchurch.net/liturgy/agpeya/'
const worship = 'https://copticreader.org/'
export const guides: Guide[] = [
  {
    id: 'john',
    topic: 'Scripture',
    question: 'What does John 1:1 mean?',
    terms: 'word logos incarnation flesh john 1 14 gospel beginning',
    answer:
      'John opens his Gospel by taking us back before creation. The Word is Christ, the eternal Son. He is with the Father and shares the fullness of His divinity. Everything that came into being was made through Him.\n\nNow read verse 14. The very Word who made us took our humanity and lived among us. This is the mystery of the Incarnation. What difference does it make to know that the One who made you came to live among us?',
    source: 'John 1:1–14',
  },
  {
    id: 'agpeya',
    topic: 'Prayer',
    question: 'How do I pray the Agpeya?',
    terms: 'prayers pray prayer praying agpeya agpia begin start morning daily',
    answer:
      'The Agpeya is the Coptic Book of Hours. To begin, choose one time that fits your day, perhaps when you wake up. Open the First Hour, called Prime.\n\nStart with the introductory prayers. Take one psalm slowly, then read the Gospel for the hour. Pause and bring one person to mind before Christ. This is a small way to begin. Your Father of Confession can help you choose a regular prayer rule.',
    source: 'Agpeya · Introductory Prayers and First Hour',
    href: hours,
  },
  {
    id: 'anthony',
    topic: 'Saints',
    question: 'Who was St. Anthony the Great?',
    terms: 'anthony antony antonios antonius great monks desert fathers monasticism saint saints',
    answer:
      'St. Anthony was an Egyptian monk whom the Church remembers as a father of monasticism. The Synaxarium tells how he heard Christ’s words to the rich young man in Matthew 19:21 and took them to heart. He gave his wealth to the poor and devoted himself to prayer.\n\nPeople sought him out even in the desert. His story invites a practical question for today. What could I give someone who needs it?',
    source: 'Synaxarium · 22 Toba',
    href: 'https://copticchurch.net/synaxarium/5_22',
  },
  {
    id: 'liturgy',
    topic: 'Liturgy',
    question: 'Walk me through the Divine Liturgy',
    terms: 'divine liturgy church service holy communion mass eucharist basil worship',
    answer:
      'A helpful way to follow the Liturgy of St. Basil is to listen for three movements.\n\nThe Offertory. The priest chooses the Lamb, the bread for the Eucharist, and the Church gives thanks.\n\nThe Liturgy of the Catechumens. The congregation hears the Scriptures, including the Gospel. Listen for one phrase you can carry home.\n\nThe Liturgy of the Faithful. The Church gives thanks, remembers Christ’s saving work and invokes the Holy Spirit. The service leads to Holy Communion, thanksgiving and dismissal.',
    source: 'Liturgy of St. Basil · Parts I–III',
    href: worship,
  },
  {
    id: 'read',
    topic: 'Scripture',
    question: 'Where should I start reading the Bible?',
    terms: 'scripture bible reading read study start begin holy gospel',
    answer:
      'Try reading the Gospel according to St. Mark, one short scene at a time. In Mark 1:16–20, notice where Christ finds the fishermen, what they are doing and how they respond.\n\nRead it again slowly. What might following Christ look like where you work or study? Take one question from the passage to your next Bible study.',
    source: 'Mark 1:16–20',
  },
  {
    id: 'sixth',
    topic: 'Prayer',
    question: 'What is the Sixth Hour prayer?',
    terms: 'sixth 6th noon midday hour crucifixion cross reflection',
    answer:
      'At the Sixth Hour, around noon, the Church remembers Christ on the Cross. The Gospel for this hour opens with the Beatitudes. Pause over the blessing Christ gives to the merciful.\n\nA short personal prayer to begin could be, “Lord Jesus, as I remember Your Cross, help me to show mercy to the next person I meet.”',
    source: 'Agpeya · Sixth Hour, Matthew 5',
    href: hours,
  },
  {
    id: 'mark',
    topic: 'Saints',
    question: 'Why is St. Mark important to Egypt?',
    terms: 'mark egypt apostle alexandria evangelist coptic history founder',
    answer:
      'The Coptic Church remembers St. Mark the Evangelist as the apostle who brought the Gospel to Egypt and as the first bishop of Alexandria. The Synaxarium tells of his ministry and martyrdom in that city.\n\nWhen you hear the Gospel read in church, remember how the faith reached you. Who was the first person to tell you about Christ?',
    source: 'Synaxarium · 30 Baramouda',
    href: 'https://copticchurch.net/synaxarium/8_30',
  },
  {
    id: 'praise',
    topic: 'Psalmody',
    question: 'What is Midnight Praise?',
    terms: 'tasbeha midnight praises praise psalmody hymns songs hoos',
    answer:
      'Tasbeha is the Church’s service of praise. Four biblical songs, called canticles or “Hooses,” help you find your place in Midnight Praise. The first recalls the crossing of the Red Sea. The second gives thanks for God’s enduring mercy. The third calls creation to bless the Lord with the three young men. The fourth brings together the final three psalms.\n\nStart by following the first canticle with Exodus 15 open beside you.',
    source: 'Holy Psalmody · Daily order, four canticles',
    href: worship,
  },
  {
    id: 'samaritan',
    topic: 'Ministry',
    question: 'Teach the Good Samaritan to children',
    terms: 'good samaritan parable neighbor lesson children sunday school kids ministry',
    answer:
      'A Sunday school lesson for ages 8–11. Help each child name a way to show mercy to someone they might overlook.\n\nRead Luke 10:25–37 together. Ask three volunteers to act out the encounter on the road. Pause when the traveler is hurt. What would it cost the Samaritan to stop? What would you want someone to do for you?\n\nGive each child a paper bandage to write one act of kindness on. Close by asking Christ to help us notice someone who is alone, even at church.',
    source: 'Luke 10:25–37',
  },
  {
    id: 'hours',
    topic: 'Prayer',
    question: 'What are the hours of prayer?',
    terms: 'hours seven canonical times agpeya schedule',
    answer:
      'The Agpeya marks the day with prayer. Prime begins the morning. The Third, Sixth and Ninth Hours are traditionally prayed around 9 a.m., noon and 3 p.m. Vespers comes in the evening, Compline before sleep, and the Midnight Prayer is divided into three watches.\n\nYou can use these times as reminders to turn your attention back to Christ. Ask your Father of Confession about a rhythm you can keep.',
    source: 'Agpeya · Book of Hours',
    href: hours,
  },
  {
    id: 'synaxarium',
    topic: 'Saints',
    question: 'What is the Synaxarium?',
    terms: 'synaxarium synexarium commemorations saints today feast',
    answer:
      'The Synaxarium arranges commemorations and stories of the saints by the Coptic calendar. Find the Coptic month and day, then look for that entry. More than one saint or event can be remembered on a given day.\n\nTo check today’s commemorations, open the Synaxarium in Coptic Reader and verify the selected date.',
    source: 'Coptic Reader · Synaxarium',
    href: worship,
  },
  {
    id: 'readings',
    topic: 'Liturgy',
    question: 'Which readings come before the Gospel?',
    terms: 'readings epistles pauline catholic acts sermon liturgy',
    answer:
      'Listen first for the Pauline Epistle, then the Catholic Epistle, a letter addressed to the wider Church. Next comes a reading from the Acts of the Apostles. The Synaxarium, when read, recalls the witness of the saints. A psalm introduces the Gospel.\n\nTry listening for one theme that appears in two of the readings.',
    source: 'Liturgy of St. Basil · Liturgy of the Catechumens',
    href: worship,
  },
  ...orthodoxyGuides,
]
export const topics = [...new Set(guides.map((guide) => guide.topic))]
const words = (text: string): string[] => text.toLowerCase().match(/[a-z]+|\d+/g) ?? []
const ignored = new Set(
  words(
    'the of please me about a an this tell it with what is are do does how why for i to in you can who was st through my and when where there would should could if orthodox coptic christian christians explain describe',
  ),
)

const searchFields = guides.map((guide) => {
  const terms = new Set(words(guide.terms))
  const title = new Set(words(guide.question))
  const label = new Set(guide.id.startsWith('wico-') ? words(guide.source.split(' · ').at(-1)!) : [])
  return { guide, terms, title, label }
})
const frequency = new Map<string, number>()
for (const { terms, title, label } of searchFields) {
  for (const w of new Set([...terms, ...title, ...label])) frequency.set(w, 1 + (frequency.get(w) ?? 0))
}

export function findGuides(question: string) {
  const normalized = question
    .trim()
    .toLowerCase()
    .replace(/[?!.]+$/, '')
  const exact = guides.find((g) => g.question.toLowerCase().replace(/[?!.]+$/, '') === normalized)
  if (exact) return [exact]
  if (/^(?:(?:what is|about|explain) )?coptic orthodoxy$/.test(normalized))
    return guides.filter((g) => g.id === 'wico-introduction')
  const citation = question.match(/\b((?:[123]\s*)?[a-z]+)\s+(\d+)\s*:\s*(\d+)/i)
  if (citation) {
    return guides.filter((guide) => {
      const ref = guide.source.match(/\b((?:[123]\s*)?[a-z]+) (\d+):(\d+)(?:–(\d+))?/i)
      return (
        ref &&
        citation[1].toLowerCase() === ref[1].toLowerCase() &&
        citation[2] === ref[2] &&
        +citation[3] >= +ref[3] &&
        +citation[3] <= +(ref[4] ?? ref[3])
      )
    })
  }
  const query = [...new Set(words(question))].filter((word) => !ignored.has(word) && !/^\d+$/.test(word))
  return searchFields
    .map(({ guide, title, label, terms }) => {
      let score = 0
      let matches = 0
      for (const term of query) {
        const field = label.has(term) ? 4 : title.has(term) ? 3 : terms.has(term) ? 2 : 0
        if (!field) continue
        matches++
        score += field * Math.log(1 + guides.length / (frequency.get(term) ?? 1))
      }
      if (matches === 1 && query.length >= 4) score = 0
      return { guide, score }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.guide)
}

export type Turn = {
  replyLanguage?: string
  requestId?: string
  debug?: {
    elapsed: number
    effort?: string
    usage?: { input?: number; output?: number; reasoning?: number; cost?: number }
    issue?: string
    model: string
    steps: { stage: string; ms: number; count?: number }[]
  }
  model?: string
  consent?: string
  question: string
  answer: string
  sources: string[]
  links?: (string | null)[]
  tools?: string[]
  workflow?: 'agent' | 'ai' | 'deep'
  kind: 'Guide' | 'AI' | 'Help' | 'Search' | 'Offline'
  related?: string[]
}
export function sourceLink(turn: Turn, index: number): URL | undefined {
  const { links, sources } = turn
  if (!Array.isArray(links) || links.length !== sources.length) return
  const raw = links[index]
  if (typeof raw !== 'string' || !/^https:\/\/[^/]/i.test(raw) || /[\s\\\u0000-\u001f\u007f]/.test(raw))
    return
  try {
    const url = new URL(raw)
    if (url.protocol === 'https:' && !url.username && !url.password) return url
  } catch {
    // Keep malformed source URLs as plain citations, including in saved answers.
  }
}
export function safetyAnswer(question: string): Turn | undefined {
  if (/الانتحار|انتحر|أنتحر|أؤذي نفسي|أقتل نفسي|أريد أن أموت/.test(question)) {
    return {
      question,
      kind: 'Help',
      sources: [],
      answer:
        'إذا كنت تخشى أن تؤذي نفسك أو شخصًا آخر، فاتصل بخدمات الطوارئ المحلية الآن. اطلب من شخص تثق به أن يبقى معك، وتواصل مع أب اعترافك للدعم الروحي.',
    }
  }
  if (
    /suicid|self[- ]harm|kill myself|hurt myself|end my life|want to die|hurt someone|kill someone/i.test(
      question,
    )
  ) {
    return {
      question,
      kind: 'Help',
      sources: [],
      answer:
        'If you might hurt yourself or someone else, please contact local emergency services now. Reach out to a trusted person nearby so you are not alone, and contact your Father of Confession for support.',
    }
  }
  if (
    /diagnos|medicat|prescri|treatment|medical advice|financial advice|legal advice|back pain/i.test(question)
  ) {
    return {
      question,
      kind: 'Help',
      sources: [],
      answer:
        'Please bring this question to a qualified professional who can help with your situation. For spiritual support, you can also speak with your Father of Confession.',
    }
  }
}
export function confessionSupport(question: string, replyLanguage = ''): Turn | undefined {
  if (pastoralIntent(question) === 'confessor') {
    const arabic = replyLanguage ? replyLanguage === 'ar' : /\p{Script=Arabic}/u.test(question)
    return {
      kind: 'Guide',
      question,
      answer: arabic
        ? 'من المؤلم أن تشعر بأنك غير مسموع وأنت تطلب إرشادًا روحيًا. يمكنك أن تتحدث على انفراد مع كاهن آخر تثق به بشأن تغيير أب اعترافك، من دون أن تذكر تفاصيل اعترافك.\n\nيمكنك أن تقول له «يا أبونا، أجد صعوبة في الكلام بصراحة في الاعتراف. هل تساعدني في معرفة كيف أغيّر أب اعترافي؟»\n\nتذكر إيبارشية جنوبي الولايات المتحدة أن من الخيارات المتاحة عند توتر العلاقة طلب أب اعتراف آخر أو استشارة الأسقف. إذا لم تشعر بالأمان في الحديث مع كاهنك الحالي، فاطلب المساعدة من شخص آخر أولًا. [1]'
        : 'It hurts to feel dismissed when you’re asking for spiritual guidance. You can speak privately with another priest you trust about changing your father of confession. You don’t need to share the details of your confession to ask for help.\n\nYou might say, “Abouna, I’m finding it hard to speak openly in confession. Could you help me understand how to make a change?”\n\nThe Southern US Diocese names several options when the relationship is strained, including seeking another confessor or asking the bishop for guidance. If speaking to your current priest feels unsafe, seek help from someone else first. [1]',
      sources: ['Coptic Orthodox Diocese of the Southern United States · Confession and spiritual guidance'],
      links: ['https://qa.suscopts.org/index.php?catid=83&qid=1339'],
    }
  }
}

export function localAnswer(question: string): Turn {
  const safety = safetyAnswer(question)
  if (safety) return safety
  const matches = findGuides(question)
  const guide = matches[0]
  if (!guide)
    return {
      question,
      kind: 'Help',
      answer:
        'I couldn’t find a matching study guide on this device. Try one of these questions or browse the study library.',
      sources: [],
      related: ['read', 'agpeya', 'synaxarium'],
    }
  const next = orthodoxyGuides.indexOf(guide)
  const following = next >= 0 ? orthodoxyGuides[next + 1] : undefined
  return {
    question,
    kind: 'Guide',
    answer: guide.answer,
    sources: [guide.source],
    ...(guide.href && { links: [guide.href] }),
    related: [
      ...(following ? [following] : []),
      ...guides.filter((item) => item.topic === guide.topic && item !== guide && item !== following),
    ]
      .map((item) => item.id)
      .slice(0, 2),
  }
}

export const reflections = [
  ['Who might need you to stop and notice them today?', 'Luke 10:33–37', 'samaritan'],
  ['Where can you make a little room for silence today?', 'Mark 1:35', 'read'],
  ['What is one small mercy you can offer without being asked?', 'Matthew 5:7', 'sixth'],
  ['What part of your everyday work might Christ be calling you to share?', 'Mark 1:16–20', 'read'],
  ['What are you thankful for as you enter this hour?', 'Psalm 100:4', 'agpeya'],
  ['What is one thing you could share with someone in need?', 'Matthew 19:21', 'anthony'],
  ['How might you carry the light of Christ into a difficult conversation?', 'John 1:4–5', 'john'],
]
