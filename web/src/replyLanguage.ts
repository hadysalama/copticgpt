// A script can be shared by many languages. Let the model distinguish them.
// Only retry clear script mismatches. An unrecognized script never blocks a user.
const scripts = [
  'Latin',
  'Arabic',
  'Greek',
  'Coptic',
  'Cyrillic',
  'Hebrew',
  'Devanagari',
  'Ethiopic',
  'Bengali',
  'Thai',
  'Hangul',
  'Tamil',
  'Telugu',
  'Georgian',
  'Armenian',
  'Gujarati',
  'Malayalam',
  'Kannada',
  'Gurmukhi',
  'Myanmar',
  'Sinhala',
  'Khmer',
].map((name) => ({
  name,
  pattern: new RegExp('\\p{Script=' + name + '}', 'gu'),
}))
scripts.push({ name: 'East Asian', pattern: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu })
export function writingSystem(value: string) {
  const letters = value.match(/\p{L}/gu)?.length ?? 0
  if (letters < 3) return
  return scripts.find((s) => (value.match(s.pattern)?.length ?? 0) > letters * 0.65)?.name
}

export function languageName(code: string) {
  if (!/^[a-z]{2,3}$/.test(code)) return
  return new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(code)
}

// Only validate a declared language where the script gives strong evidence.
// Several languages use more than one writing system in everyday usage.
const scriptNames: Record<string, string> = {
  Latn: 'Latin',
  Arab: 'Arabic',
  Grek: 'Greek',
  Copt: 'Coptic',
  Cyrl: 'Cyrillic',
  Hebr: 'Hebrew',
  Deva: 'Devanagari',
  Ethi: 'Ethiopic',
  Beng: 'Bengali',
  Thai: 'Thai',
  Kore: 'Hangul',
  Taml: 'Tamil',
  Telu: 'Telugu',
  Geor: 'Georgian',
  Armn: 'Armenian',
  Gujr: 'Gujarati',
  Mlym: 'Malayalam',
  Knda: 'Kannada',
  Guru: 'Gurmukhi',
  Mymr: 'Myanmar',
  Sinh: 'Sinhala',
  Khmr: 'Khmer',
  Hans: 'East Asian',
  Hant: 'East Asian',
  Jpan: 'East Asian',
}

export function expectedScript(question: string, code = '') {
  if (!code) {
    if (/\b(?:translate|translation|bilingual|transliterate)\b|ترجم|بلغتين/iu.test(question)) return
    return writingSystem(question)
  }
  if (!/^[a-z]{2,3}$/.test(code) || /^(?:az|bs|ha|kk|ks|ku|mn|pa|sd|sr|uz)$/.test(code)) return
  const script = new Intl.Locale(code).maximize().script
  return script ? scriptNames[script] : undefined
}

export function mismatchedScript(answer: string, expected: string | undefined) {
  return (
    !!expected &&
    answer.split('\n\n').some((paragraph) => {
      const actual = writingSystem(paragraph)
      return actual && actual !== expected
    })
  )
}
