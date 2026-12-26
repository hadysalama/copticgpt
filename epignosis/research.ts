import type { Stage, Issue } from './diagnostics.ts'
import { Annotation, END, START, StateGraph } from '@langchain/langgraph'
import { z } from 'zod'
import { reason } from './answers.ts'
import { toolCaller } from './models.ts'
import type { Passage } from './pinecone.ts'
import { asksForFathers, parseVerse } from './verses.ts'
import { comparisonQueries } from './compare.ts'
import { dayReadings, synaxariumDay } from './synaxarium.ts'
import { readService, requestedService } from './services.ts'
import { normalize, tokens } from './terms.ts'
import { intent, privateTopic } from './routing.ts'
import { broadCommentary } from '../web/src/commentary.ts'
import { reasoningRequest } from '../web/src/reasoning.ts'
import { webSearch } from './web.ts'
import type { Turn } from '../web/src/library.ts'

type Options = Parameters<typeof reason>[3] & {
  web: boolean
  planner: boolean
  retrieveOnly?: boolean
  notify?: (status: string) => void
  evidence?: (passages: Passage[]) => void
  mark?: (stage: Stage, count?: number) => void
  problem?: (issue: Issue) => void
  now?: Date
  calendar?: (day: Parameters<typeof dayReadings>[0]) => Promise<Passage[]>
  comparison?: (requests: ReturnType<typeof comparisonQueries>) => Promise<Passage[]>
  search?: (query: string) => Promise<Passage[]> | Passage[]
  fathers?: (key: string, question: string) => Promise<Passage[]>
}
type Call = {
  model: string
  name: 'direct' | 'lookup_fathers' | 'search_library' | 'search_web'
  query: string
}
const argument = z.strictObject({
  query: z
    .string()
    .trim()
    .min(2)
    .max(180)
    .regex(/^[^\p{C}]+$/u),
})
const descriptors = {
  lookup_fathers:
    'Look up early Church Fathers (ECF) on one explicit Bible verse. Use that exact verse as query.',
  search_library:
    'Find biblical, spiritual, liturgical or theological readings. Return a concise topic or verse as query.',
  search_web:
    'Find current public information or online sources. Return topic keywords, no personal data or URLs.',
}

async function askPlanner(question: string, options: Options, model: string): Promise<Call | undefined> {
  if (options.signal.aborted || (options.quota && !(await options.quota.available(true)))) return
  if (options.signal.aborted || (await options.reserve?.('planner')) === false || options.signal.aborted)
    return
  options.quota?.dispatched()
  options.mark?.('planner')
  options.notify?.(
    model === toolCaller ? 'Choosing a tool with ScaleDown' : 'Choosing a tool with the selected model',
  )
  const tools = Object.entries(descriptors)
    .filter(([name]) => name !== 'search_web' || options.web)
    .map(([name, description]) => ({
      type: 'function',
      function: {
        name,
        description,
        parameters: {
          type: 'object',
          properties: { query: { type: 'string' } },
          required: ['query'],
          additionalProperties: false,
        },
      },
    }))
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.any([options.signal, AbortSignal.timeout(model === toolCaller ? 2000 : 5500)]),
    headers: { Authorization: 'Bearer ' + options.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      reasoning:
        model === options.model.id ? reasoningRequest(options.model.menu, options.reasoning) : undefined,
      messages: [
        {
          role: 'system',
          content:
            'Decide whether research is needed. For ordinary conversation, personal encouragement or rewriting supplied text without factual claims, call no tool and reply DIRECT. For church teaching, biblical and factual questions select the most relevant tool. Use web only for current information or requested online sources. Never put private details in queries.',
        },
        { role: 'user', content: question },
      ],
      tools,
      tool_choice: 'auto',
      provider: {
        sort: 'price',
        require_parameters: true,
        data_collection: options.allowRetention ? 'allow' : 'deny',
        zdr: !options.allowRetention,
        max_price: { prompt: 0, completion: 0, request: 0 },
      },
    }),
  })
  if (response.status === 429) await options.quota?.check(response)
  if (!response.ok) return
  const data = await response.json()
  const calls = data.choices?.[0]?.message?.tool_calls
  if (data.model !== model || Number(data.usage?.cost) !== 0) return
  if (!calls?.length && data.choices?.[0]?.message?.content?.trim() === 'DIRECT')
    return { name: 'direct', query: '', model }
  if (!Array.isArray(calls) || calls.length !== 1) return
  const fn = calls[0]?.function
  if (
    !fn ||
    !tools.some((t) => t.function.name === fn.name) ||
    typeof fn.arguments !== 'string' ||
    fn.arguments.length > 1500
  )
    return
  const { query } = argument.parse(JSON.parse(fn.arguments))
  if (
    fn.name === 'lookup_fathers' &&
    (!parseVerse(question) || parseVerse(query)?.key !== parseVerse(question)?.key)
  )
    return
  return { name: fn.name, query, model }
}
export async function planCall(question: string, options: Options) {
  if (options.retrieveOnly || (!options.deep && !options.web && !options.workflow)) return
  if (options.planner) {
    const call = await askPlanner(question, options, toolCaller).catch(() => undefined)
    if (call) return call
  }
  if (options.model.tools && !options.signal.aborted)
    return askPlanner(question, options, options.model.id).catch(() => undefined)
}

export function sourceLinks(sources: string[], passages: Passage[]) {
  return sources.map((s) => passages.find((p) => p.source === s)?.url ?? null)
}

const Research = Annotation.Root({
  call: Annotation<Call | undefined>(),
  passages: Annotation<Passage[]>(),
  tools: Annotation<string[]>(),
  result: Annotation<Awaited<ReturnType<typeof reason>> | null>(),
  retried: Annotation<boolean>(),
  fresh: Annotation<boolean>(),
})

// Per-request graph. Secrets and service clients stay in the closure, outside
// the graph state. No conversation checkpoint, network tracing or arbitrary URL tool.
export async function research(question: string, history: Turn[], options: Options) {
  const explicit = parseVerse(question)
  // Only resolve an elliptical follow-up locally. Web and planner inputs stay
  // confined to the current question, including when the prior message had a verse.
  const followUp =
    !explicit &&
    /\b(that verse|this verse|same passage|what about|on it|that passage|he say|they say)\b/i.test(question)
  const prior = followUp ? (history.at(-1)?.question ?? '') : ''
  const verse = explicit ?? parseVerse(prior)
  const request = intent(question)
  const broad = !!verse && broadCommentary(question)
  const patristic = broad || asksForFathers(question) || asksForFathers(prior)
  const started = Date.now()
  const notify = options.notify ?? (() => {})
  const webAllowed = options.web && !request.personal
  const service = !request.personal && requestedService(question, options.now)
  const day = !request.personal && options.calendar && synaxariumDay(question, options.now)
  const comparisons = !request.personal && options.comparison ? comparisonQueries(question) : []
  const quote =
    !request.personal && /(?:check|verify|quote|who (?:said|wrote)|did .* say|مصدر|قال)/i.test(question)
      ? question.match(/[“"«]([^”"»]{12,360})[”"»]/u)?.[1]
      : undefined
  const special = !!(service || day || comparisons.length || quote)
  let direct = request.direct && !special && !verse && !patristic
  let synthesized = false
  const wantsOnline = webAllowed && request.online
  // A permission setting is not a search request. Search the web only for an
  // online intent, a validated planner choice or a gap in local evidence.
  const needsOnline = (call: Call | undefined, passages: Passage[]) =>
    webAllowed &&
    !direct &&
    (wantsOnline || call?.name === 'search_web' || !passages.length || (patristic && passages.length < 2))
  const searched = new Map<string, Promise<Passage[]>>()
  const search = (query: string) => {
    const previous = searched.get(query)
    if (previous) return previous
    const hits = Promise.resolve()
      .then(() => options.search?.(query) ?? [])
      .catch(() => [])
    searched.set(query, hits)
    return hits
  }
  const graph = new StateGraph(Research)
    .addNode('route', async () => {
      const call =
        direct || special || verse || request.online || request.personal || patristic
          ? undefined
          : await planCall(question, options).catch(() => undefined)
      if (direct || call?.name === 'direct') {
        direct = true
        options.mark?.('direct')
        return { tools: ['No lookup needed'] }
      }
      return {
        call,
        tools: call
          ? [call.model === toolCaller ? 'ScaleDown selected a tool' : 'Model selected a tool']
          : [],
      }
    })
    .addNode('special', async ({ tools }) => {
      const readings: Passage[] = []
      const steps = [...tools]
      if (day && options.calendar) {
        notify('Reading the Synaxarium for ' + day.label)
        const hits = await options.calendar(day).catch(() => {
          options.problem?.('lookup_error')
          return []
        })
        options.mark?.('calendar', hits.length)
        readings.push(...hits)
        steps.push('Synaxarium · ' + day.label + ' (' + hits.length + ')')
      }
      if (comparisons.length && options.comparison) {
        const names = comparisons.map((c) => c.label).join(', ')
        notify('Searching the commentary collections of ' + names)
        const hits = await options.comparison(comparisons).catch(() => {
          options.problem?.('lookup_error')
          return []
        })
        options.mark?.('comparison', hits.length)
        readings.push(...hits)
        steps.push('Commentaries · ' + names + ' (' + hits.length + ')')
      }
      if (quote) {
        notify('Checking the quoted words against the library')
        const phrase = (value: string) =>
          normalize(value)
            .replace(/[^\p{L}\p{N}]+/gu, ' ')
            .trim()
        const exact = (await search(quote)).filter(
          (p) => phrase(quote).length > 8 && (' ' + phrase(p.text) + ' ').includes(' ' + phrase(quote) + ' '),
        )
        options.mark?.('quotation', exact.length)
        steps.push('Wording matches (' + exact.length + ')')
        return {
          tools: steps,
          passages: exact,
          result: {
            sources: exact.map((p) => p.source),
            answer: exact.length
              ? 'I found this wording in the following passages after normalizing punctuation and spacing. A match does not establish who first said it. ' +
                exact.map((_, i) => '[' + (i + 1) + ']').join(' ')
              : 'I couldn’t confirm that wording in the passages retrieved. A different translation or incomplete scan may explain the gap.',
          },
        }
      }
      if (service) {
        const title =
          service.name === 'readings'
            ? 'Katameros'
            : service.name === 'lookup_lexicon'
              ? 'Royal Archives Greek lexicon'
              : 'Royal Archives parallel Bible'
        if (!webAllowed && !readings.length)
          return {
            tools: steps,
            result: {
              sources: [],
              answer:
                'Turn on Web next to the mode selector to check ' +
                title +
                '. Your permission is needed before making that request.',
            },
          }
        if (webAllowed) {
          notify('Consulting ' + title)
          const hits = await readService(service, options.signal).catch(() => [])
          options.mark?.(
            service.name === 'readings'
              ? 'readings'
              : service.name === 'lookup_lexicon'
                ? 'lexicon'
                : 'scripture',
            hits.length,
          )
          if (!hits.length) options.problem?.('lookup_error')
          steps.push(title + ' (' + hits.length + ')')
          readings.unshift(...hits)
          if (!hits.length && !readings.length)
            return {
              tools: steps,
              result: {
                sources: [],
                answer:
                  'I couldn’t verify that entry with ' +
                  title +
                  '. Please check the date, verse or word and try again.',
              },
            }
        }
      }
      options.evidence?.(readings.slice(0, 5))
      return { passages: readings.slice(0, 5), tools: steps }
    })
    .addNode('lookup', async ({ tools, passages }) => {
      notify('Finding patristic references to ' + verse!.label)
      const hits = await options.fathers!(verse!.key, request.personal ? verse!.label : question).catch(
        () => {
          options.problem?.('lookup_error')
          return []
        },
      )
      options.mark?.('patristics', hits.length)
      options.evidence?.(hits)
      if (hits.length) notify('Reading the surrounding passages in ' + hits.length + ' sources')
      return {
        passages: [...passages, ...hits],
        tools: [...tools, 'Fathers on ' + verse!.label + ' (' + hits.length + ')'],
      }
    })
    .addNode('library', async ({ call, tools, passages }) => {
      const query = request.personal
        ? privateTopic(question, verse?.label)
        : call?.name === 'search_library'
          ? call.query
          : (verse?.label ?? question)
      notify('Searching the Epignosis library')
      const secondary =
        options.workflow === 'deep' && !patristic && !request.personal
          ? query !== question
            ? question
            : (verse?.label ??
              normalize(question)
                .split(' ')
                .filter((s) => s.length > 4)
                .slice(0, 6)
                .join(' '))
          : ''
      const compare = !!secondary && secondary !== query
      if (compare) notify('Comparing results from two library searches')
      const [primary, extra] = await Promise.all([
        search(query),
        compare ? search(secondary) : Promise.resolve([]),
      ])
      const hits = [
        ...primary.slice(0, 3),
        ...extra.filter((p) => !primary.some((a) => a.source === p.source)),
        ...primary.slice(3),
      ].slice(0, 5)
      if (compare) options.mark?.('comparison', extra.length)
      options.mark?.('library', hits.length)
      options.evidence?.(hits)
      return {
        passages: [...passages, ...hits].slice(0, 5),
        tools: [...tools, (compare ? 'Two library searches (' : 'Library (') + hits.length + ')'],
      }
    })
    .addNode('online', async ({ call, tools, passages }) => {
      const focused = patristic || call?.name === 'lookup_fathers'
      const query =
        focused && explicit
          ? '"' + explicit.label + '" Church Fathers commentary'
          : call?.name === 'search_web'
            ? call.query
            : (explicit?.label ?? question)
      const lookup = async (site?: Parameters<typeof webSearch>[2]) => {
        try {
          const hits = await webSearch(query, options.signal, site)
          return {
            hits,
            label:
              (site === 'catenabible.com'
                ? 'Catena'
                : site === 'newadvent.org'
                  ? 'New Advent'
                  : (site ?? 'Web')) +
              ' (' +
              hits.length +
              ')',
          }
        } catch {
          return { hits: [] as Passage[], label: (site ?? 'Web') + ' unavailable' }
        }
      }
      notify(focused ? 'Searching Catena and New Advent' : 'Searching the web with Exa')
      const worship = /agp[ie]|agbe|اجبي|أجبي/i.test(question)
        ? ('copticchurch.net' as const)
        : /tasbe|hymn|لحن|تسبح/i.test(question)
          ? ('tasbeha.org' as const)
          : /psalmody|liturgy|قداس/i.test(question)
            ? ('copticreader.org' as const)
            : ('suscopts.org' as const)
      const results = focused
        ? await Promise.all([lookup('catenabible.com'), lookup('newadvent.org')])
        : options.workflow && !/\b(news|latest|today|recent|current)\b/i.test(question)
          ? await Promise.all([lookup(worship), lookup()])
          : [await lookup()]
      if (focused && !results.some((r) => r.hits.length)) results.push(await lookup())
      const hits = focused
        ? results
            .flatMap((r) => r.hits.slice(0, 1))
            .concat(results.flatMap((r) => r.hits.slice(1, 2)))
            .slice(0, 2)
        : results.flatMap((r) => r.hits.slice(0, results.length > 1 ? 2 : 4))
      options.mark?.(focused ? 'archives' : 'web', hits.length)
      if (results.some((r) => r.label.endsWith('unavailable'))) options.problem?.('lookup_error')
      const steps = [...tools, ...results.map((r) => r.label)]
      if (!passages.length && !hits.length && options.search) {
        notify('Checking the library for related sources')
        const backup = await search(question)
        options.mark?.('library', backup.length)
        return { passages: backup, tools: [...steps, 'Library (' + backup.length + ')'] }
      }
      return {
        passages: [...passages, ...hits.filter((h) => !passages.some((p) => p.source === h.source))],
        tools: steps,
      }
    })
    .addNode('synthesize', async ({ passages, tools }) => {
      if (options.retrieveOnly) {
        options.evidence?.(passages)
        return { tools, result: null }
      }
      synthesized = true
      notify(
        direct
          ? 'Preparing a personal response'
          : options.deep
            ? 'Comparing the evidence across sources'
            : 'Preparing a cited answer',
      )
      options.evidence?.(passages)
      options.mark?.('answer', passages.length)
      const budget = Math.max(1000, 160_000 - (Date.now() - started))
      const modelSignal = AbortSignal.any([
        options.signal,
        AbortSignal.timeout(Math.min(options.deep ? 85_000 : 65_000, budget)),
      ])
      let limited = false
      const generate = async (signal: AbortSignal, quick = false) => {
        try {
          return await reason(question, history, passages, {
            ...options,
            direct,
            signal,
            ...(quick ? { deep: false, workflow: options.workflow ? ('ai' as const) : undefined } : {}),
          })
        } catch (error) {
          const message = error instanceof Error ? error.message : ''
          if (message === 'App quota exhausted') {
            limited = true
            options.problem?.('app_quota')
            return null
          }
          if (message === 'Usage check unavailable' || message === 'Provider refused request') {
            limited = true
            options.problem?.(message === 'Usage check unavailable' ? 'budget_error' : 'provider_error')
            return null
          }
          if (message === 'Free quota exhausted' || message === 'Provider busy') {
            limited = true
            options.problem?.(message === 'Free quota exhausted' ? 'provider_quota' : 'provider_busy')
            return null
          }
          options.problem?.(
            signal.aborted
              ? 'timeout'
              : message === 'Provider length limit'
                ? 'provider_length'
                : message === 'Provider busy'
                  ? 'provider_busy'
                  : message === 'Incomplete answer'
                    ? 'incomplete_answer'
                    : message === 'Unknown source'
                      ? 'unknown_citation'
                      : error instanceof SyntaxError
                        ? 'invalid_json'
                        : message === 'AI service unavailable'
                          ? 'provider_error'
                          : 'invalid_answer',
          )
          return null
        }
      }
      let result = await generate(modelSignal)
      const remaining = 160_000 - (Date.now() - started)
      const fallback =
        !limited &&
        (options.deep || !!options.workflow) &&
        (passages.length > 0 || direct) &&
        !result &&
        remaining > 6500 &&
        !options.signal.aborted
      if (fallback) {
        options.mark?.('retry', passages.length)
        notify(direct ? 'Retrying your response' : 'Retrying in CopticGPT with the same sources')
        result = await generate(AbortSignal.any([options.signal, AbortSignal.timeout(remaining)]), true)
      }
      options.mark?.('validation', result?.sources.length ?? 0)
      if (!direct && result && !result.sources.length) options.problem?.('no_matches')
      if (result?.sources.length) notify('Checked citation numbers against the sources')
      return { result, tools: fallback ? [...tools, 'Retried in CopticGPT'] : tools }
    })
    .addNode('refine', async ({ call, tools, passages }) => {
      const alternate =
        call?.name === 'search_library' && call.query !== question
          ? question
          : (explicit?.label ?? tokens(question).slice(0, 6).join(' '))

      notify('Checking another library query')
      const more = alternate && !searched.has(alternate) ? [...(await search(alternate))] : []
      if (webAllowed && alternate && !passages.some((p) => p.source.startsWith('Web · ')) && !patristic) {
        notify('Looking for other web references')
        const hits = await webSearch(alternate, options.signal).catch(() => [])
        options.mark?.('web', hits.length)
        more.unshift(...hits)
      }
      const unique = more.filter((p) => !passages.some((old) => old.source === p.source))
      options.mark?.('retry', unique.length)
      const combined = [...passages.slice(0, 3), ...unique, ...passages.slice(3)]
      return {
        retried: true,
        fresh: unique.length > 0,
        passages: combined.slice(0, 5),
        tools: [...tools, 'Second library search (' + unique.length + ' new)'],
      }
    })
    .addEdge(START, 'route')
    .addConditionalEdges(
      'route',
      ({ call }) =>
        direct
          ? 'synthesize'
          : special
            ? 'special'
            : verse && options.fathers && (patristic || call?.name === 'lookup_fathers')
              ? 'lookup'
              : wantsOnline || (webAllowed && call?.name === 'search_web')
                ? 'online'
                : 'library',
      ['special', 'lookup', 'library', 'synthesize', 'online'],
    )
    .addConditionalEdges(
      'special',
      ({ result }) =>
        result
          ? END
          : comparisons.length && verse && patristic && options.fathers
            ? 'lookup'
            : wantsOnline && !service && !day
              ? 'online'
              : 'synthesize',
      ['lookup', 'online', 'synthesize', END],
    )
    .addConditionalEdges(
      'lookup',
      ({ passages, call }) =>
        !passages.length ? 'library' : needsOnline(call, passages) ? 'online' : 'synthesize',
      ['library', 'online', 'synthesize'],
    )
    .addConditionalEdges(
      'library',
      ({ passages, call }) => (needsOnline(call, passages) ? 'online' : 'synthesize'),
      ['online', 'synthesize'],
    )
    .addEdge('online', 'synthesize')
    .addConditionalEdges(
      'synthesize',
      ({ result, call, retried }) =>
        !direct &&
        !special &&
        !request.personal &&
        !retried &&
        result &&
        !result.sources.length &&
        options.search &&
        (explicit || options.workflow || (call?.name === 'search_library' && call.query !== question)) &&
        Date.now() - started < 115_000
          ? 'refine'
          : END,
      ['refine', END],
    )
    .addConditionalEdges('refine', ({ fresh }) => (fresh ? 'synthesize' : END), ['synthesize', END])
    .compile()
  const state = await graph.invoke(
    { tools: [], passages: [], result: null, retried: false },
    { signal: options.signal, recursionLimit: 12 },
  )
  return { ...state, direct, synthesized }
}
