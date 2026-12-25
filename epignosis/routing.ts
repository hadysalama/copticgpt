// Classify clear intents locally before sharing the question with any tool.
// Ambiguous research questions can still use the optional model planner.
const webRequest =
  /\b(?:search (?:the )?(?:web|internet)|look (?:it )?up online|online sources?|web search|latest|current(?:ly)?|recent|news|today|catena(?:bible)?|new advent)\b|ابحث في الإنترنت|احدث|أحدث|اليوم/iu
const privateRequest =
  /\b(?:my|our) (?:priest|confessor|spiritual father|father of confessions?)\b|\b(?:switch|change|changing|leave|find another) (?:my |a |the )?(?:priest|confessor|spiritual father|father of confessions?)\b|أب اعترافي|أبي الروحي|اب اعترافي|mi confesor|mon confesseur/iu
const needsSources =
  /\b(?:citations?|cite|sources?|evidence|teachings?|rules?|official|doctrine|canon(?:s|ical)?|scripture|bible|church policy|verses?|commentar(?:y|ies)|according to|church says?|what does|is it (?:permitted|allowed))\b|مصادر|تعاليم|قوانين|تفسير|الكتاب المقدس/iu
const conversation =
  /^(?:hi|hello|hey|thanks?|thank you|good (?:morning|evening)|who are you|what can you do|مرحبا|شكر[ًاا]*|bonjour|hola)[\s!?.؟،]*$/iu
const support =
  /\b(?:i (?:feel|am feeling|am struggling|am scared|am hurt|am grieving|need encouragement|need comfort)|i['’]m (?:feeling|struggling|scared|hurt|grieving)|please (?:encourage|comfort) me|help me (?:talk to|speak to|apologize to))\b|أشعر|أنا حزين|انا حزين|me siento|je me sens/iu
const drafting =
  /\b(?:write|draft|rewrite|rephrase|translate|polish|compose)\b.{0,38}\b(?:email|e-mail|note|text|message|invitation|announcement|apology|this|following)\b/iu

export function intent(question: string) {
  const personal = privateRequest.test(question) || support.test(question)
  const online = webRequest.test(question)
  const direct =
    !online &&
    !needsSources.test(question) &&
    (personal || conversation.test(question.trim()) || drafting.test(question))
  return { direct, personal, online }
}

export function broadCommentary(question: string) {
  return /\b(?:all|every|available|any|various|different)\s+(?:the\s+)?(?:available\s+)?(?:commentar(?:y|ies)|commentators?|interpretations?)\b|جميع التفاسير|كل التفاسير/iu.test(
    question,
  )
}
