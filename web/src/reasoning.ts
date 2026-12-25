// A model's own OpenRouter card determines the vocabulary. A generic
// "reasoning" parameter alone doesn't promise any particular effort levels.
export type ReasoningMenu = {
  choices: string[]
  default?: string
  toggle?: boolean
}
type Card = {
  mandatory?: boolean
  supported_efforts?: unknown
  default_effort?: unknown
  default_enabled?: boolean
}
export function menuFromCard(card: Card | undefined): ReasoningMenu | undefined {
  if (!card) return
  const choices = Array.isArray(card.supported_efforts)
    ? [
        ...new Set(
          card.supported_efforts.filter(
            (s): s is string =>
              typeof s === 'string' && /^[a-z][a-z0-9_]{0,20}$/.test(s) && !(s === 'none' && card.mandatory),
          ),
        ),
      ]
    : []
  if (choices.length) {
    const preferred =
      card.default_enabled === false && choices.includes('none') ? 'none' : card.default_effort
    return {
      choices,
      default: typeof preferred === 'string' && choices.includes(preferred) ? preferred : undefined,
    }
  }
  if (card.mandatory === false) {
    return {
      choices: ['on', 'off'],
      toggle: true,
      default: typeof card.default_enabled === 'boolean' ? (card.default_enabled ? 'on' : 'off') : undefined,
    }
  }
}
export function reasoningRequest(menu?: ReasoningMenu, choice?: string) {
  if (choice === undefined) return undefined
  if (!menu?.choices.includes(choice))
    throw Error('This model does not support that reasoning setting. Check Settings.')
  return menu.toggle ? { enabled: choice === 'on', exclude: true } : { effort: choice, exclude: true }
}
