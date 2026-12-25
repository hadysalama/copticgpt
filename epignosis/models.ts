export const automaticRouter = 'openrouter/free'
export const toolCaller = 'scaledown/toolcall:free'
export const recommendedModel = 'nvidia/nemotron-3.5-super-vl:free'

export type FreeModel = {
  id: string
  name: string
  reasoning: boolean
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
      contextTokens: m.top_provider?.context_length ?? m.context_length,
      outputTokens: m.top_provider?.max_completion_tokens,
      structured: params.includes('structured_outputs'),
      tools: params.includes('tools') && params.includes('tool_choice'),
    })
  }
  return [automatic, ...Array.from(choices.values()).sort((a, b) => a.name.localeCompare(b.name))]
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
      expires = Date.now() + 300000
    } catch {
      // On an outage, don't authorize new requests against stale prices.
      cached = [automatic]
      expires = Date.now() + 30000
    }
    return cached
  })().finally(() => {
    inflight = undefined
  })
  return inflight
}
