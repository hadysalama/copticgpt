import { ReasoningPicker, type ReasoningSettings } from './ReasoningPicker.tsx'
import type { ReasoningMenu } from './reasoning.ts'
import { useState } from 'react'
import { Brain, Unplug } from 'lucide-react'
import { connectReasoner, resetProvider, useProvider } from './provider.ts'
import { modelCost, paidReasoners, reasonerFor } from './reasoners.ts'
import './reasoners.css'

const money = (amount: number) => amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const rate = (value: number) =>
  '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
export function DevReasoners({
  menus,
  ...settings
}: ReasoningSettings & { menus?: Record<string, ReasoningMenu> }) {
  const { busy } = settings
  const active = useProvider()
  const [choice, choose] = useState<string>(active?.paid?.id ?? paidReasoners[0].id)
  const selected = reasonerFor(choice) ?? paidReasoners[0]
  const menu = menus?.[choice]
  const [error, setError] = useState('')
  const [users, setUsers] = useState('1000')
  const [questions, setQuestions] = useState('3')
  const [input, setInput] = useState('4500')
  const [output, setOutput] = useState('600')
  const estimates = [users, questions, input, output].map(Number)
  const valid = estimates.every((n) => Number.isInteger(n) && n > 0 && n <= 1_000_000)
  const monthly = Number(users) * Number(questions) * 30 * 1.25
  const cost = monthly * modelCost(selected, Number(input), Number(output))
  if (active && !active.paid) return null
  return (
    <details className="devReasoners" open={active?.paid ? true : undefined}>
      <summary>
        <Brain aria-hidden="true" />
        {active?.paid ? 'Paid · ' + active.paid.name : 'Paid reasoning models'}
      </summary>
      <form
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          const field = e.currentTarget.elements.namedItem('devKey') as HTMLInputElement | null
          if (busy || !menu) return
          try {
            connectReasoner(selected.id, field?.value.trim())
            setError('')
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Could not connect the selected model.')
          } finally {
            if (field) field.value = ''
          }
        }}
      >
        <label>
          Paid model
          <select
            aria-label="Paid model"
            value={choice}
            disabled={busy}
            onChange={(e) => {
              choose(e.target.value)
              setError('')
            }}
          >
            {['Lower cost', 'Midrange', 'Occasional use'].map((label, i) => (
              <optgroup key={label} label={label}>
                {paidReasoners
                  .filter((model) => {
                    const baseline = 112500 * modelCost(model, 4500, 600)
                    return (baseline <= 35 ? 0 : baseline <= 50 ? 1 : 2) === i
                  })
                  .map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <p>
          {selected.description} Context up to {selected.context.toLocaleString()} tokens.
        </p>
        {menu ? (
          <ReasoningPicker id={choice} menu={menu} {...settings} />
        ) : (
          <p role="alert">Model information unavailable. Reconnect before using this model.</p>
        )}
        {menu && <p>Higher reasoning can take longer and increase output costs.</p>}
        <div className="devRates">
          <div>
            <strong>{rate(selected.prompt)}</strong>Input / 1M
          </div>
          <div>
            <strong>{rate(selected.completion)}</strong>Output / 1M
          </div>
        </div>
        <p>
          USD per million tokens on {selected.providers.join(' or ')}. Routes above these rates are blocked.{' '}
          <a href={'https://openrouter.ai/' + selected.id} target="_blank" rel="noopener noreferrer">
            Check pricing
          </a>
        </p>
        {!active?.paid && (
          <>
            <label>
              OpenRouter API key
              <input
                type="password"
                required
                name="devKey"
                spellCheck={false}
                autoCapitalize="none"
                autoComplete="off"
                maxLength={2048}
                placeholder="Use a funded key with a spending limit"
              />
            </label>
            <p>
              Paid requests use your own balance and the selected provider’s data terms. Your key stays in
              this tab and goes directly to OpenRouter. Reload to return to free models.
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        {active?.paid?.id !== choice && (
          <button className="primary" type="submit" disabled={busy || !menu}>
            {active?.paid ? 'Switch paid model' : 'Use paid model for this session'}
          </button>
        )}
        {active?.paid && (
          <button className="row danger" type="button" disabled={busy} onClick={resetProvider}>
            <Unplug />
            Return to free models
          </button>
        )}
      </form>
      <details className="costPreview">
        <summary>Estimate monthly costs</summary>
        <div className="devRates">
          {(
            [
              ['Daily users', users, setUsers],
              ['Questions per user', questions, setQuestions],
              ['Input tokens', input, setInput],
              ['Output incl. reasoning', output, setOutput],
            ] as const
          ).map(([label, value, update]) => (
            <label key={label}>
              {label}
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="1000000"
                step="1"
                value={value}
                onChange={(event) => update(event.target.value)}
              />
            </label>
          ))}
        </div>
        <output aria-live="polite">
          {valid ? (
            <>
              <strong>{money(cost)} / month</strong>
              {cost > 50 ? 'Over $50 before other services.' : money(50 - cost) + ' left for other services.'}
            </>
          ) : (
            'Enter positive whole numbers up to 1,000,000.'
          )}
        </output>
        <p>
          Estimate for 30 days, including 25% extra calls. Token counts are averages per call. Hosting,
          retrieval, taxes and fees are extra. This estimate doesn’t enforce a budget.
        </p>
      </details>
    </details>
  )
}
