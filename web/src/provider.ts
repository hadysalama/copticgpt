import type { ReasoningMenu } from './reasoning.ts'
import { useSyncExternalStore } from 'react'
import { citedAnswer, copiedText } from './citations.ts'
import { expectedScript, languageName, mismatchedScript } from './replyLanguage.ts'
import { basePrompt, directPrompt, sourcePrompt, taskPrompt } from './prompt.ts'
import { type Turn } from './library.ts'
import { openRouterEndpoint, reasonerFor, reasoningOptions, type Reasoner } from './reasoners.ts'

export type Protocol = 'chat' | 'messages' | 'responses' | 'gemini'
type Config = { endpoint: string; model: string; protocol: Protocol }
export type Prepared = Turn & { readings?: { source: string; text: string; url?: string }[] }
type Provider = Config & { id: string; paid?: Reasoner }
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
  return startProvider(config, key)
}

// Only the dedicated picker may reuse a paid-session credential. Arbitrary
// endpoints and the generic provider form always require their own new key.
export function connectReasoner(id: string, key?: string) {
  const preset = reasonerFor(id)
  if (!preset) throw Error('Choose a supported paid model.')
  const reuse = active?.paid && active.endpoint === openRouterEndpoint && active.protocol === 'chat'
  const credential = key || (reuse ? token : '')
  if (!credential) throw Error('Enter your OpenRouter key.')
  return startProvider({ endpoint: openRouterEndpoint, model: id, protocol: 'chat' }, credential, preset)
}

function startProvider(config: Config, key: string, paid?: Reasoner) {
  const endpoint = endpointFor(config)
  if (!/^[\x21-\x7e]{1,2048}$/.test(key) || endpoint.includes(key) || config.model.includes(key))
    throw new Error('Keep the API key in its own field.')
  resetProvider()
  token = key
  active = { model: config.model, protocol: config.protocol, endpoint, id: crypto.randomUUID(), paid }
  listeners.forEach((fn) => fn())
  return active
}
type Exchange = Pick<Turn, 'question' | 'answer'>
type Payload = {
  menu?: ReasoningMenu
  reasoning?: string
  consent: string
  history: Exchange[]
  workflow: string
  replyLanguage: string
}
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
  const { endpoint, protocol, model, paid } = current
  if (paid && !input.menu)
    throw new Error('Reconnect to check this model’s reasoning settings before sending.')
  const started = performance.now()
  if (paid && !readings.length && turn.sources.length)
    return {
      ...turn,
      answer: 'These sources have no public excerpts to share with your model. No paid request was made.',
    }
  const history = input.history.slice(-2).flatMap((t) => [
    { role: 'user', content: t.question },
    { role: 'assistant', content: t.answer.slice(0, 1600) },
  ])
  const system = [
    basePrompt,
    readings.length ? sourcePrompt : directPrompt,
    taskPrompt(turn.question, input.workflow),
    input.replyLanguage ? 'Reply in ' + (languageName(input.replyLanguage) ?? input.replyLanguage) + '.' : '',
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
        : {
            model,
            messages: [{ role: 'system', content: system }, ...messages],
            ...(paid ? reasoningOptions(paid, readings.length > 0, input.menu, input.reasoning) : {}),
          }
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
    if (paid && !response.ok) {
      if (response.status === 402) throw new Error('The OpenRouter balance or key spending limit is too low.')
      if (response.status === 401)
        throw new Error('OpenRouter could not verify your key. Reconnect in Settings.')
      if (response.status === 404 || response.status === 503)
        throw new Error('No route is available at this price. Try another model in Settings.')
      if (response.status === 429)
        throw new Error('This provider is busy. Wait a moment or choose another paid model.')
    }
    if (!response.ok)
      throw new Error('Provider returned HTTP ' + response.status + '. Check the model, key and quota.')
    const data = await response.json().catch(() => null)
    abort.throwIfAborted()
    if (paid && data?.choices?.[0]?.finish_reason !== 'stop') {
      throw new Error('The provider stopped before completing the answer. No automatic retry was sent.')
    }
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
    if (paid && turn.debug) {
      const elapsed = turn.debug.elapsed + Math.round(performance.now() - started)
      const usage = data?.usage
      const count = (value: unknown) =>
        typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
      result.debug = {
        ...turn.debug,
        model,
        elapsed,
        effort: input.reasoning,
        steps: [...turn.debug.steps, { stage: 'provider', ms: elapsed }],
        usage: {
          input: count(usage?.prompt_tokens),
          output: count(usage?.completion_tokens),
          reasoning: count(usage?.completion_tokens_details?.reasoning_tokens),
          cost: Number.isFinite(usage?.cost) && usage.cost >= 0 ? usage.cost : undefined,
        },
      }
    }
    const expected = input.replyLanguage ? expectedScript(turn.question, input.replyLanguage) : undefined
    const languageError = 'Your provider answered in a different writing system. No automatic retry was sent.'
    if (!readings.length && mismatchedScript(text, expected)) throw new Error(languageError)
    if (!readings.length)
      return {
        ...result,
        answer: 'Unverified draft from your provider. No supporting excerpts were available.\n\n' + text,
      }
    let parsed
    try {
      parsed = citedAnswer(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''), readings)
      if (!parsed.sources.length || copiedText(parsed.answer, readings)) throw Error()
    } catch {
      throw new Error('I couldn’t verify the citations from your provider.')
    }
    if (mismatchedScript(parsed.answer, expected)) throw new Error(languageError)
    return {
      ...result,
      ...parsed,
      links: parsed.sources.map((s) => readings.find((r) => r.source === s)?.url ?? null),
    }
  } finally {
    signal.removeEventListener('abort', clear)
    previous.removeEventListener('abort', clear)
  }
}
