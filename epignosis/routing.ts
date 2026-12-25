// Classify clear intents locally before sharing the question with any tool.
// Ambiguous research questions can still use the optional model planner.
import { pastoralIntent } from '../web/src/pastoral.ts'

const webRequest =
  /\b(?:search (?:the )?(?:web|internet)|look (?:it )?up online|online sources?|web search|latest|current(?:ly)?|recent|news|today|catena(?:bible)?|new advent)\b|ابحث في الإنترنت|احدث|أحدث|اليوم/iu
const needsSources =
  /\b(?:citations?|cite|sources?|evidence|teachings?|rules?|official|doctrine|canon(?:s|ical)?|scripture|bible|church policy|verses?|commentar(?:y|ies)|according to|church says?|what does|is it (?:permitted|allowed))\b|مصادر|تعاليم|قوانين|هل يجوز|هل يسمح|مسموح|تفسير|الكتاب المقدس/iu
const conversation =
  /^(?:hi|hello|hey|thanks?|thank you|good (?:morning|evening)|who are you|what can you do|مرحبا|شكر[ًاا]*|bonjour|hola)[\s!?.؟،]*$/iu
const support =
  /\b(?:i (?:feel|am feeling|am struggling|am scared|am hurt|am grieving|need encouragement|need comfort)|i['’]m (?:feeling|struggling|scared|hurt|grieving)|hurts? me|please (?:encourage|comfort) me|help me (?:talk to|speak to|apologize to))\b|[أا]شعر|[أا]نا (?:حزين|خايف|زعلان|مجروح)|me siento|je me sens/iu
const drafting =
  /\b(?:write|draft|rewrite|rephrase|translate|polish|compose)\b.{0,38}\b(?:email|e-mail|note|text|message|invitation|announcement|apology|this|following)\b/iu

export function intent(question: string) {
  const personal = !!pastoralIntent(question) || support.test(question)
  const online = !personal && webRequest.test(question)
  const direct =
    !online &&
    !needsSources.test(question) &&
    (personal || conversation.test(question.trim()) || drafting.test(question))
  return { direct, personal, online }
}

// Index only a public topic or a normalized verse label, never the personal account.
export function privateTopic(question: string, verseLabel?: string) {
  return (
    verseLabel ??
    (/confess|اعتراف|spiritual father|الروحي/i.test(question)
      ? 'Coptic Orthodox guidance on changing a spiritual father'
      : 'Coptic Orthodox pastoral care and spiritual guidance')
  )
}
