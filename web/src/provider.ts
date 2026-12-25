import { useSyncExternalStore } from 'react'
import { citedAnswer, copiedText } from './citations.ts'
import { basePrompt, directPrompt, sourcePrompt, taskPrompt } from './prompt.ts'
import { type Turn } from './library.ts'

export type Protocol = 'chat' | 'messages' | 'responses' | 'gemini'
type Config = { endpoint: string; model: string; protocol: Protocol }
export type Prepared = Turn & { readings?: { source: string; text: string; url?: string }[] }
type Provider = Config & { id: string }
const listeners = new Set<() => void>()
let active: Provider | null = null
let token = ''
let session = new AbortController()
export function useProvider() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => active,
  )
}
export function resetProvider() {
  session.abort()
  session = new AbortController()
  token = ''
  active = null
  listeners.forEach((fn) => fn())
}
export function endpointFor(config: Config) {
  let url: URL
  try {
    url = new URL(config.endpoint.trim())
  } catch {
    throw new Error('Enter a full HTTPS endpoint.')
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.hostname === globalThis.location?.hostname
  )
    throw new Error('Use an external HTTPS URL without credentials, a query or a fragment.')
  if (!/^[\p{L}\p{N}._:/@+\-]{1,180}$/u.test(config.model) || config.model.includes('..'))
    throw new Error('Check the model ID.')
  if (config.protocol === 'gemini') {
    url.pathname =
      url.pathname.replace(/\/$/, '') + '/' + encodeURIComponent(config.model) + ':generateContent'
  }
  return url.href
}
export function connectProvider(config: Config, key: string) {
  const endpoint = endpointFor(config)
  if (!/^[\x21-\x7e]{1,2048}$/.test(key) || endpoint.includes(key) || config.model.includes(key))
    throw new Error('Keep the API key in its own field.')
  resetProvider()
  token = key
  active = { ...config, endpoint, id: crypto.randomUUID() }
  listeners.forEach((fn) => fn())
  return active
}
type Exchange = Pick<Turn, 'question' | 'answer'>
type Payload = { consent: string; history: Exchange[]; workflow: string; replyLanguage: string }
export async function completeWithProvider(
  prepared: Prepared,
  input: Payload,
  signal: AbortSignal,
): Promise<Turn> {
  const { readings, ...turn } = prepared
  if (!readings) return turn
  const current = active
  if (!current || !input.consent.startsWith('custom/' + current.id + '/'))
    throw new Error('The provider changed. Review your settings.')
  const { endpoint, protocol, model } = current
  const history = input.history.slice(-2).flatMap((t) => [
    { role: 'user', content: t.question },
    { role: 'assistant', content: t.answer.slice(0, 1600) },
  ])
  const system = [
    basePrompt,
    readings.length ? sourcePrompt : directPrompt,
    taskPrompt(turn.question, input.workflow),
    input.replyLanguage ? 'Reply in language code ' + input.replyLanguage + '.' : '',
    readings.length
      ? 'Use only the supplied readings as evidence. Return only JSON of the form {"paragraphs":[{"text":"Paraphrase","citations":[1]}]}. Each paragraph needs relevant source numbers. Return {"paragraphs":[]} for insufficient evidence. No Markdown or URLs.'
      : 'No sources are supplied. You may draft a ministry document or provide general background. Be explicit about uncertainty. No citations, quotations, or URLs. Return plain text.',
  ].join(' ')
  const user = JSON.stringify({
    question: turn.question,
    sources: readings.map(({ source, text }, i) => ({ number: i + 1, source, text })),
  })
  const messages = [...history, { role: 'user', content: user }]
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  let body: object
  if (protocol === 'messages') {
    headers['x-api-key'] = token
    headers['anthropic-version'] = '2023-06-01'
    headers['anthropic-dangerous-direct-browser-access'] = 'true'
    body = { model, system, messages }
  } else if (protocol === 'gemini') {
    headers['x-goog-api-key'] = token
    body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
    }
  } else {
    headers.Authorization = 'Bearer ' + token
    body =
      protocol === 'responses'
        ? { model, instructions: system, input: messages, store: false }
        : { model, messages: [{ role: 'system', content: system }, ...messages] }
  }
  const controller = new AbortController()
  const clear = () => controller.abort()
  const previous = session.signal
  signal.throwIfAborted()
  previous.addEventListener('abort', clear, { once: true })
  signal.addEventListener('abort', clear, { once: true })
  const abort = controller.signal
  try {
    // Anthropic's Messages API requires max_tokens. Use its current published
    // maximum for this exact model, without choosing an app output budget.
    if (protocol === 'messages' && new URL(endpoint).hostname === 'api.anthropic.com') {
      const details = await fetch('https://api.anthropic.com/v1/models/' + encodeURIComponent(model), {
        headers,
        signal: abort,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null)
      abort.throwIfAborted()
      if (!Number.isSafeInteger(details?.max_tokens) || details.max_tokens < 1)
        throw new Error(
          'Could not verify the output maximum required by Anthropic. Check your model ID and API access.',
        )
      body = { ...body, max_tokens: details.max_tokens }
    }
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: abort,
    }).catch(() => {
      throw new Error('Provider unreachable. Verify the endpoint and browser access (CORS).')
    })
    if (!response.ok)
      throw new Error('Provider returned HTTP ' + response.status + '. Check the model, key and quota.')
    const data = await response.json().catch(() => null)
    abort.throwIfAborted()
    const output =
      protocol === 'messages'
        ? data?.content
            ?.filter((c: { type: string }) => c.type === 'text')
            .map((c: { text: string }) => c.text)
            .join('')
        : protocol === 'gemini'
          ? data?.candidates?.[0]?.content?.parts
              ?.filter((p: { thought?: boolean }) => !p.thought)
              .map((p: { text: string }) => p.text)
              .join('')
          : protocol === 'responses'
            ? data?.output
                ?.filter((m: { type: string }) => m.type === 'message')
                .flatMap((m: { content: unknown[] }) => m.content)
                .filter((c: { type: string }) => c.type === 'output_text')
                .map((c: { text: string }) => c.text)
                .join('')
            : data?.choices?.[0]?.message?.content
    if (typeof output !== 'string' || !output.trim() || output.includes(token))
      throw new Error('The provider returned an unusable answer.')
    const text = output
      .trim()
      .replace(/^[\s\S]*<\/think>/i, '')
      .replace(/<think>[\s\S]*/i, '')
      .trim()
    if (!text) throw new Error('The provider did not finish answering.')
    const result = { ...turn, kind: 'AI' as const, model, consent: input.consent }
    if (!readings.length)
      return {
        ...result,
        answer: 'Unverified draft from your provider. No supporting excerpts were available.\n\n' + text,
      }
    try {
      const parsed = citedAnswer(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''), readings)
      if (!parsed.sources.length || copiedText(parsed.answer, readings)) throw Error()
      return {
        ...result,
        ...parsed,
        links: parsed.sources.map((s) => readings.find((r) => r.source === s)?.url ?? null),
      }
    } catch {
      throw new Error('I couldn’t verify the citations from your provider.')
    }
  } finally {
    signal.removeEventListener('abort', clear)
    previous.removeEventListener('abort', clear)
  }
}
