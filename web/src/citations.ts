type Passage = { source: string; text: string }
export function citedAnswer(answer: string, passages: Passage[]) {
  const sources: string[] = []
  const { paragraphs } = JSON.parse(answer)
  if (!Array.isArray(paragraphs)) throw new Error('Missing paragraphs')
  const text = paragraphs
    .map(({ text, citations }) => {
      if (typeof text !== 'string' || !text.trim() || !Array.isArray(citations) || !citations.length)
        return ''
      const clean = text.replace(/\[(?:citations?|sources?)?\s*:?[\s\d,;-]*\]/gi, '').trim()
      if (!clean) return ''
      const markers = new Set<string>()
      for (const n of citations) {
        const ref = passages[n - 1]
        if (!Number.isInteger(n) || !ref) throw new Error('Unknown source')
        if (!sources.includes(ref.source)) sources.push(ref.source)
        markers.add('[' + (sources.indexOf(ref.source) + 1) + ']')
      }
      return clean + ' ' + [...markers].join(' ')
    })
    .filter(Boolean)
    .join('\n\n')
  if (!sources.length || !text)
    return {
      answer:
        'I couldn’t verify an answer from the available sources. Try a specific passage, saint or prayer.',
      sources,
    }
  return { answer: text, sources }
}

// Suppress long copies of the attached readings even when a generated
// answer omits quotation marks. Numbers in brackets are server citations.
export function copiedText(answer: string, readings: Passage[]) {
  const normalize = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
  const response = normalize(answer)
  if (response.length < 96) return false
  return readings.some(({ text }) => {
    const source = normalize(text)
    for (let start = 0; start + 96 <= response.length; start += 12) {
      if (source.includes(response.slice(start, start + 96))) return true
    }
    return false
  })
}
