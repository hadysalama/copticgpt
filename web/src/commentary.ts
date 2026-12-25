export const writers = [
  {
    label: 'Malaty',
    collection: 'Fr. Tadros Y. Malaty',
    names: /\b(?:malat[yi]|melat[yi]|tadrou?ss?)\b|تادرس|ملط[يى]/u,
  },
  {
    label: 'Fekry',
    collection: 'Fr. Antonios Fekry',
    names: /\bf[ei]kr[yi]\b|(?:^|[^\p{L}])و?فكر[يى](?!\p{L})/u,
  },
  {
    label: 'Lamei',
    collection: 'Fr. Dawood Lamei',
    names: /\blam(?:ei|ie|e[’']?[iy]|[iy])\b|لا?مع[يى]/u,
  },
]

export function broadCommentary(question: string) {
  return /\b(?:all|every|available|any|various|different)\s+(?:the\s+)?(?:available\s+)?(?:commentar(?:y|ies)|commentators?|interpretations?)\b|جميع التفاسير|كل التفاسير/iu.test(
    question,
  )
}

export function namedWriters(question: string) {
  const q = question
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{M}ـ]/gu, '')
  return writers.filter((w) => w.names.test(q)).sort((a, b) => q.search(a.names) - q.search(b.names))
}

// Short original summaries, checked against the indicated PDF pages. A parish
// commentary in a collection need not have been written by its namesake.
export const modernNotes = [
  {
    key: '1John.5.16',
    verse: '1 John 5:16',
    label: 'Malaty',
    source: 'Fr. Tadros Y. Malaty · 1 John 2 John 3 John · p. 54',
    url: 'https://drive.google.com/file/d/1h0xmRUMFvgEfxozPgXSQRtPGeVOdwVRw/view#page=54',
    en: 'Fr. Tadros Malaty connects the danger with choosing sin and refusing repentance. He points out that John leaves the reader free to pray even in that case.',
    ar: 'يربط القمص تادرس يعقوب ملطي الخطر بتعمّد الخطية ورفض التوبة. ويلفت النظر إلى أن يوحنا يترك للمؤمن حرية الصلاة حتى في هذه الحالة.',
  },
  {
    key: '1John.5.16',
    verse: '1 John 5:16',
    label: 'Fekry',
    source: 'Fr. Antonios Fekry · 1 John (Arabic) · St. Mina · p. 54',
    url: 'https://drive.google.com/file/d/17_cXt8XAuhrgGor2GVPwP3tgZnj97dHq/view#page=54',
    en: 'Fr. Antonios Fekry describes someone who falls through weakness and still wants to change. He encourages prayer for forgiveness and relates this prayer to confession and absolution.',
    ar: 'يصف القس أنطونيوس فكري إنسانًا يسقط عن ضعف ويظلّ يجاهد ليتغيّر. ويحثّ على طلب المغفرة له ويربط هذه الصلاة بالاعتراف وصلاة التحليل.',
  },
  {
    key: '1John.5.16',
    verse: '1 John 5:16',
    label: 'Lamei',
    source: 'Fr. Dawood Lamei · 1 John (Arabic) · St. Mina · p. 30',
    url: 'https://drive.google.com/file/d/1DnAbW9WkHO87niB-41luWKwtv7eFmncX/view#page=30',
    en: 'The commentary in the Fr. Dawood Lamei collection asks how we could know that someone will persist in refusing repentance. It urges readers to keep praying for people while they are alive.',
    ar: 'يذكّر التفسير الوارد في مجموعة أبونا داود لمعي بأننا لا نعلم إن كان الإنسان سيظل رافضًا للتوبة إلى نهاية حياته. لذلك يشجّعنا على مواصلة الصلاة من أجله ما دام حيًا.',
  },
]

export function modernSelection(question: string, key: string) {
  const named = namedWriters(question)
  const modern = /\bmodern\b|المعاصرين|الحديثة/iu.test(question)
  const patristic = /\b(?:ecfs?|fathers|patristic\w*)\b|ال[اآ]باء/iu.test(question)
  const all = broadCommentary(question)
  const includeModern =
    !(patristic && /\b(?:only|exclusively)\b|فقط/iu.test(question)) &&
    (named.length || modern || (all && !patristic))
  const includeFathers = patristic || (!named.length && !modern)
  const notes = includeModern
    ? modernNotes.filter(
        (n) =>
          (n.key === key || n.verse === key) && (!named.length || named.some((w) => w.label === n.label)),
      )
    : []
  return { notes, includeFathers }
}
