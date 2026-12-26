// Classify clear intents locally before sharing the question with any tool.
// Ambiguous research questions can still use the optional model planner.
import { pastoralIntent } from '../web/src/pastoral.ts'
import type { Turn } from '../web/src/library.ts'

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

// Some free routes ask that personal data be kept out of requests. The free
// router may choose one of them. Use a fixed public topic for those routes,
// never a paraphrase that could still carry a name or private circumstances.
export function publicPrompt(model: string, question: string, history: Turn[], verseLabel?: string) {
  if (!model.startsWith('nvidia/') && model !== 'openrouter/free') return { question, history }
  if (!intent(question).personal)
    return { question, history: history.filter((turn) => !intent(turn.question).personal) }
  const topic = verseLabel
    ? 'the teaching of ' + verseLabel
    : /griev|bereave|loss|حزن|فقد/u.test(question.toLowerCase())
      ? 'comfort in grief'
      : /scared|afraid|fear|خائف|خايف/iu.test(question)
        ? 'comfort in times of fear'
        : /apolog|اعتذر/iu.test(question)
          ? 'how to offer a sincere apology'
          : privateTopic(question)
  const language = /\p{Script=Arabic}/u.test(question)
    ? 'ar'
    : /mi confesor|me siento/iu.test(question)
      ? 'es'
      : /mon confesseur|je me sens/iu.test(question)
        ? 'fr'
        : 'en'
  return {
    question:
      'Offer compassionate Coptic Orthodox guidance on ' +
      topic +
      '. Give one practical step. Do not assume personal details.',
    history: [],
    language,
  }
}
