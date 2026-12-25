import { menuFromCard, type ReasoningMenu } from '../web/src/reasoning.ts'
import { reasonerFor } from '../web/src/reasoners.ts'
export const automaticRouter = 'openrouter/free'
export const toolCaller = 'scaledown/toolcall:free'
export const recommendedModel = 'nvidia/nemotron-3.5-super-vl:free'

export type FreeModel = {
  id: string
  name: string
  reasoning: boolean
  menu?: ReasoningMenu
  structured: boolean
  tools?: boolean
  contextTokens?: number
  outputTokens?: number
}
type CatalogRow = {
  id?: string
  name?: string
  pricing?: Record<string, string | number>
  architecture?: { input_modalities?: string[]; output_modalities?: string[] }
  reasoning?: Parameters<typeof menuFromCard>[0]
  supported_parameters?: string[]
  context_length?: number
  top_provider?: { context_length?: number; max_completion_tokens?: number }
}

const automatic: FreeModel = {
  id: automaticRouter,
  name: 'Automatic · Free',
  reasoning: true,
  structured: false,
}

// The free router is explicitly free. Pin choices to actual catalog IDs with
// zero prices, including request, reasoning and cache charges.
export function freeCatalog(rows: CatalogRow[]): FreeModel[] {
  const choices = new Map<string, FreeModel>()
  for (const m of rows) {
    const price = m.pricing
    if (
      !m.id ||
      m.id === automaticRouter ||
      !price ||
      price.prompt == null ||
      price.completion == null ||
      !m.architecture?.input_modalities?.includes('text') ||
      !m.architecture?.output_modalities?.includes('text') ||
      !Object.values(price).every(
        (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number(v) === 0,
      )
    )
      continue
    const params = m.supported_parameters ?? []
    choices.set(m.id, {
      id: m.id,
      name: (m.name ?? m.id).replace(/\s*\(free\)$/i, ''),
      reasoning: params.includes('reasoning'),
      menu: params.includes('reasoning') ? menuFromCard(m.reasoning) : undefined,
      contextTokens: m.top_provider?.context_length ?? m.context_length,
      outputTokens: m.top_provider?.max_completion_tokens,
      structured: params.includes('structured_outputs'),
      tools: params.includes('tools') && params.includes('tool_choice'),
    })
  }
  return [automatic, ...Array.from(choices.values()).sort((a, b) => a.name.localeCompare(b.name))]
}

// Dev returns just the controls for selected price-capped routes. Shared
// credentials can only be used with freeCatalog, even on a Dev host.
export function paidMenus(rows: CatalogRow[]) {
  const menus: Record<string, ReasoningMenu> = {}
  for (const row of rows) {
    if (!row.id || !reasonerFor(row.id) || !row.supported_parameters?.includes('reasoning')) continue
    const menu = menuFromCard(row.reasoning)
    if (menu) menus[row.id] = menu
  }
  return menus
}
let paid: Record<string, ReasoningMenu> = {}
export async function availablePaidMenus() {
  await availableModels()
  return paid
}
let cached: FreeModel[] = [automatic]
let expires = 0
let inflight: Promise<FreeModel[]> | undefined
export async function availableModels() {
  if (Date.now() < expires) return cached
  if (inflight) return inflight
  inflight = (async () => {
    try {
      const res = await fetch('https://openrouter.ai/api/v1/models', {
        redirect: 'error',
        signal: AbortSignal.timeout(3500),
      })
      if (!res.ok) throw new Error('Unavailable catalog')
      const { data } = await res.json()
      if (!Array.isArray(data)) throw new Error('Malformed catalog')
      cached = freeCatalog(data)
      paid = paidMenus(data)
      expires = Date.now() + 300000
    } catch {
      // On an outage, don't authorize new requests against stale prices.
      cached = [automatic]
      paid = {}
      expires = Date.now() + 30000
    }
    return cached
  })().finally(() => {
    inflight = undefined
  })
  return inflight
}
