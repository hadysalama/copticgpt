import type { ReasoningMenu } from './reasoning.ts'

export type ReasoningSettings = {
  values: Record<string, string>
  change: (id: string, value: string) => void
  busy: boolean
}
export function ReasoningPicker({
  id,
  menu,
  values,
  change,
  busy,
}: { id: string; menu?: ReasoningMenu } & ReasoningSettings) {
  if (!menu) return null
  const label = menu.toggle ? 'Reasoning' : 'Reasoning effort'
  const selected = menu.choices.includes(values[id]) ? values[id] : (menu.default ?? '')
  return (
    <label className="row effort">
      {label}
      <select
        aria-label={label}
        value={selected}
        onChange={(e) => change(id, e.target.value)}
        disabled={busy}
      >
        {!menu.default && <option value="">Model default</option>}
        {menu.choices.map((c) => (
          <option key={c} value={c}>
            {c[0].toUpperCase() + c.slice(1)}
            {menu.default === c ? ' (default)' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}
