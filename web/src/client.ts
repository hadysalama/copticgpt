import type { ReasoningMenu } from './reasoning.ts'
import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import * as z from 'zod/mini'
import { sourceLink, type Turn } from './library.ts'
import { plainAnswer, shareFragment } from './sharing.ts'

export type Mode = 'agent' | 'ai' | 'deep' | 'offline'
export const modes = {
  agent: 'CopticAgent',
  ai: 'CopticGPT',
  deep: 'CopticDeepResearch',
  offline: 'CopticGPT Offline',
}
export const diagnosticsNotice =
  'The preview automatically records feature use, errors, timing and rough editing activity to improve reliability. Reports use temporary codes and are cleared after seven days. They exclude chat text, individual keys and passwords.'
export type Status = {
  stage?: 'dev' | 'tester' | 'production'
  release?: string
  model: string | null
  paidMenus?: Record<string, ReasoningMenu>
  models?: {
    id: string
    name: string
    reasoning: boolean
    menu?: ReasoningMenu
    contextTokens?: number
    outputTokens?: number
  }[]
  index: string
  books?: number
  searchable?: boolean
}
export const native = Capacitor.isNativePlatform()
type Progress = (status: string) => void
type ResearchUpdate = (
  update: Pick<Turn, 'requestId'> | Pick<Turn, 'sources' | 'links'> | { guide: Turn },
) => void

// Only a complete, prewritten guide can be shown before the final reply.
// Strip unrelated keys, including debug and tool data.
const guideFrame = z.object({
  kind: z.literal('Guide'),
  question: z.string(),
  answer: z.string(),
  sources: z.array(z.string()),
  links: z.array(z.nullable(z.string())),
})

// Both JSON and the last NDJSON event cross the same boundary. A partial or
// incompatible response must never reach a provider, the renderer or saved chats.
const optionalText = z.optional(z.string())
const optionalNumber = z.optional(z.number())
const answerSchema = z.object({
  kind: z.enum(['AI', 'Search', 'Help', 'Guide']),
  question: z.string(),
  answer: z.string(),
  sources: z.array(z.string()),
  links: z.optional(z.array(z.nullable(z.string()))),
  readings: z.optional(z.array(z.object({ source: z.string(), text: z.string(), url: optionalText }))),
  requestId: z.optional(z.string().check(z.regex(/^[a-z0-9_-]{1,100}$/i))),
  consent: optionalText,
  model: optionalText,
  tools: z.optional(z.array(z.string())),
  related: z.optional(z.array(z.string())),
  debug: z.optional(
    z.object({
      model: z.string(),
      elapsed: z.number(),
      issue: optionalText,
      effort: optionalText,
      steps: z.array(z.object({ stage: z.string(), ms: z.number(), count: optionalNumber })),
      usage: z.optional(
        z.object({
          input: optionalNumber,
          output: optionalNumber,
          reasoning: optionalNumber,
          cost: optionalNumber,
        }),
      ),
    }),
  ),
})

async function readProgress<T>(res: Response, onProgress?: Progress, onUpdate?: ResearchUpdate): Promise<T> {
  const reader = res.body?.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    while (true) {
      const chunk = await reader?.read()
      const done = !chunk || chunk.done
      pending += chunk ? decoder.decode(chunk.value, { stream: !done }) : await res.text()
      const lines = pending.split('\n')
      pending = done ? '' : lines.pop()!
      for (const line of lines) {
        if (!line.trim()) continue
        const event = JSON.parse(line)
        if (typeof event?.requestId === 'string' && /^[a-z0-9_-]{1,100}$/i.test(event.requestId))
          onUpdate?.({ requestId: event.requestId })
        if (event?.guide) {
          const frame = guideFrame.safeParse(event.guide)
          if (frame.success) {
            const { answer, sources, links } = frame.data
            if (
              answer.trim() &&
              answer.length <= 12000 &&
              sources.length &&
              sources.length <= 24 &&
              sources.length === links.length &&
              sources.every((s) => s.trim() && s.length <= 500) &&
              links.every((url, i) => url && url.length <= 2048 && sourceLink(frame.data, i))
            )
              onUpdate?.({ guide: frame.data })
          }
        }
        const { sources, links } = event?.evidence ?? {}
        if (
          Array.isArray(sources) &&
          sources.length &&
          sources.every((s) => typeof s === 'string' && s.trim())
        ) {
          const aligned = Array.isArray(links) && links.length === sources.length
          onUpdate?.({
            sources,
            links: sources.map((_, i) => (aligned && typeof links[i] === 'string' ? links[i] : null)),
          })
        }
        if (event?.error) throw new Error()
        if (event?.result != null) return event.result as T
        // Only display short activity labels. Never render model output from intermediate events.
        if (typeof event?.status === 'string') {
          const label = event.status.trim()
          if (label && label.length <= 160 && !/[\r\n]/.test(label)) onProgress?.(label)
        }
      }
      if (done) break
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    // Avoid displaying a raw server error or a fragment from a JSON parsing error.
  } finally {
    if (reader) {
      void reader.cancel().catch(() => {})
      reader.releaseLock()
    }
  }
  throw new Error('The response was interrupted. Please try again.')
}

export async function request<T>(
  path: string,
  data?: object,
  signal?: AbortSignal,
  onProgress?: Progress,
  onUpdate?: ResearchUpdate,
): Promise<T> {
  const base = native ? import.meta.env.VITE_API_ORIGIN : ''
  if (native && !base?.startsWith('https://')) throw new Error('No server configured.')
  const res = await fetch(base + '/api/' + path, {
    signal,
    redirect: 'error',
    credentials: 'omit',
    ...(data && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  })
  if (res.status === 429) throw new Error('The request limit has been reached. Please try again later.')
  if (!res.ok) throw new Error('Could not reach Epignosis. Try the on-device study guides.')
  const stream =
    res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/x-ndjson'
  const result: unknown = stream
    ? await readProgress(res, onProgress, onUpdate)
    : res.status === 204
      ? undefined
      : await res.json().catch(() => {
          throw new Error('The response was interrupted. Please try again.')
        })
  if (path !== 'ask') return result as T
  const reply = answerSchema.safeParse(result)
  if (!reply.success || !reply.data.question.trim() || (!reply.data.answer.trim() && !reply.data.readings))
    throw new Error('The response was interrupted. Please try again.')
  return reply.data as T
}

export function localDate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}
export async function shareURL(turn: Turn) {
  const origin = native ? import.meta.env.VITE_API_ORIGIN : location.origin
  if (!origin || (native && !origin.startsWith('https://'))) throw Error('No site configured')
  return new URL('/' + (await shareFragment(turn)), origin).href
}
export async function share(turn: Turn, url?: string) {
  const data = url ? { url } : { text: plainAnswer(turn) }
  if (native) await Share.share({ title: 'CopticGPT', ...data })
  else if (navigator.share) await navigator.share({ title: 'CopticGPT', ...data })
  else {
    await navigator.clipboard.writeText(url ?? plainAnswer(turn))
    return url ? 'Link copied' : 'Text copied'
  }
}

export function calendar(date: Date) {
  const civil = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  const fmt = new Intl.DateTimeFormat('en-GB-u-ca-coptic', { day: 'numeric', month: 'long', year: 'numeric' })
  return { civil, coptic: fmt.resolvedOptions().calendar === 'coptic' ? fmt.format(date) : '' }
}
