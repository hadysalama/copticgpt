import type { Status } from './client.ts'
import type { ReasoningMenu } from './reasoning.ts'

type Levels = Record<string, string>

// Keep a removed choice until the reader explicitly picks a replacement.
// Otherwise a transient catalog outage could permanently erase the preference.
export function resolveEffort(menu: ReasoningMenu | undefined, saved?: string) {
  const choice = saved || menu?.default
  const missingEffort = !!choice && !menu?.choices.includes(choice)
  return { reasoning: missingEffort ? undefined : choice, missingEffort }
}

export function changeEffort(status: Status, levels: Levels, id: string, value: string): Levels {
  const model = status.models?.find((item) => item.id === id)
  const paid = status.stage === 'dev' ? status.paidMenus?.[id] : undefined
  if (!model && !paid) return levels
  if (value && !(model?.menu ?? paid)?.choices.includes(value)) return levels
  const next = { ...levels }
  if (value) next[id] = value
  else delete next[id]
  return next
}
