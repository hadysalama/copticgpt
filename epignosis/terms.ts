const stop = new Set(
  (
    'the and was has for with are that from then they this have his were will their which through what how why who where when ' +
    'explain about does there into did you your our him and them tell can please means mean says or to is do at it on by of an in be he as we so if my its ' +
    'الى إلى عن على الذي التي كان فإن هو فى في هذا هذه من ما ان أن قال او لا عند كل كيف لماذا هل'
  ).split(' '),
)

function fold(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u0640\u064B-\u065F\u0670]/g, '')
    .replace(/ی/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) & 15))
}
function words(value: string) {
  return (value.match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    (t) => !stop.has(t) && (t.length > 1 || /\d/u.test(t)),
  )
}
// The original library-v1 topic strings are part of each verified document
// ID. Preserve Eastern Arabic numerals here even as query matching improves.
export function indexTokensV1(value: string) {
  return words(fold(value))
}
export function normalize(value: string) {
  return fold(value).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) & 15))
}
export function tokens(value: string) {
  return words(normalize(value))
}
