// The graph and offline guides must agree on sensitive pastoral questions.
// A personal question can need privacy without needing the change-of-confessor guide.
const personal =
  /\b(?:my|our) (?:(?:current|new|old|previous|former|own|local|parish) ){0,2}(?:priests?|pastors?|confessors?|spiritual fathers?|fathers? of confessions?|abouna)\b|mi confesor|mon confesseur|اب(?:ي|ويا|و)? اعترافي|اب(?:ي|ويا) الروحي|ابونا (?:جرحني|زعلني|ضايقني)/u
const change =
  /\b(?:switch(?:ed|es|ing)?|chang(?:e[ds]?|ing)|leav(?:e|ing)|find another|another|different) (?:(?:my|our|a|the|current|new|old|to|another|different) ){0,3}(?:confessors?|spiritual fathers?|fathers? of confessions?)\b/u
const confessor =
  /\b(?:confessors?|fathers? of confessions?|spiritual fathers?)\b|اب(?:ي|ويا|و)? (?:ال)?(?:اعتراف|روحي)/u
const distress =
  /\b(?:hurt\w*|harsh|rude|dismiss\w*|uncomfortable|unsafe|unkind|(?:is|was|being|very|so|really) mean)\b|جرحني|زعلني|ضايقني|قاسي|قسوة|اهانني|مش مرتاح|غير مرتاح|بيزعق/u

export function pastoralIntent(question: string) {
  const text = question
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u0640\u064b-\u065f\u0670]/g, '')
    .replace(/[ٱأإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
  if (
    change.test(text) ||
    (confessor.test(text) &&
      (distress.test(text) ||
        /اغير|تغيير|ابدل|استبدال|تبديل|اب اعتراف (?:اخر|تاني)/.test(text) ||
        /\b(?:can|should|could|may|want to) (?:i )?(?:switch|change|leave)(?=$|[.?!])/.test(text)))
  )
    return 'confessor'
  if (
    personal.test(text) ||
    /\b(?:switch(?:ing)?|chang(?:e|ing)|leav(?:e|ing)|find another)(?: my| a| the)? (?:priests?|pastors?)\b/u.test(
      text,
    )
  )
    return 'personal'
}
