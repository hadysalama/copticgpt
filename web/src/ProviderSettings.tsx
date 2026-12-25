import { useState } from 'react'
import { KeyRound, Unplug } from 'lucide-react'
import { connectProvider, resetProvider, useProvider, type Protocol } from './provider.ts'
import './provider.css'

const presets: [string, Protocol, string][] = [
  ['OpenRouter', 'chat', 'https://openrouter.ai/api/v1/chat/completions'],
  ['OpenAI', 'responses', 'https://api.openai.com/v1/responses'],
  ['Google Gemini', 'gemini', 'https://generativelanguage.googleapis.com/v1beta/models'],
  ['Anthropic', 'messages', 'https://api.anthropic.com/v1/messages'],
  ['Mistral', 'chat', 'https://api.mistral.ai/v1/chat/completions'],
  ['Groq', 'chat', 'https://api.groq.com/openai/v1/chat/completions'],
  ['OrcaRouter', 'chat', 'https://api.orcarouter.ai/v1/chat/completions'],
  ['DeepSeek', 'chat', 'https://api.deepseek.com/chat/completions'],
  ['Custom endpoint', 'chat', ''],
]
export function ProviderSettings() {
  const active = useProvider()
  const [preset, setPreset] = useState(0)
  const [protocol, setProtocol] = useState<Protocol>('chat')
  const [endpoint, setEndpoint] = useState(presets[0][2])
  const [model, setModel] = useState('')
  const [error, setError] = useState('')
  const custom = preset === presets.length - 1
  return (
    <details className="provider" open={active ? true : undefined}>
      <summary>
        <KeyRound />
        {active ? 'Your model provider' : 'Use my own API key'}
      </summary>
      {active ? (
        <>
          <p>
            Using <strong>{active.model}</strong> at <bdi>{active.endpoint}</bdi>. Your key is held in memory
            until you disconnect or reload.
          </p>
          <button className="row danger" onClick={resetProvider}>
            <Unplug /> Disconnect and forget key
          </button>
        </>
      ) : (
        <form
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault()
            const field = event.currentTarget.elements.namedItem('providerCredential') as HTMLInputElement
            try {
              connectProvider({ endpoint, protocol, model: model.trim() }, field.value.trim())
              setError('')
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Check your settings.')
            } finally {
              field.value = ''
            }
          }}
        >
          <p>
            Use a restricted key for a provider you trust. Your browser sends it directly to the selected
            endpoint. This lasts until you reload or disconnect.
          </p>
          <label>
            Provider
            <select
              value={preset}
              onChange={(e) => {
                const i = Number(e.target.value)
                setPreset(i)
                setProtocol(presets[i][1])
                setEndpoint(presets[i][2])
                setModel(
                  presets[i][0] === 'OrcaRouter'
                    ? 'deepseek/deepseek-v4.1-flash-1214-free'
                    : presets[i][0] === 'Groq'
                      ? 'qwen/qwen3.8-27b'
                      : '',
                )
                setError('')
              }}
            >
              {presets.map(([name], i) => (
                <option key={name} value={i}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {presets[preset][0] === 'OrcaRouter' && (
            <p>
              Rotating free models require an eligible GitHub-linked account. A short prompt limit may reject
              larger requests. Check your plan before changing the model.
            </p>
          )}
          {custom && (
            <label>
              API format
              <select value={protocol} onChange={(e) => setProtocol(e.target.value as Protocol)}>
                <option value="chat">OpenAI Chat Completions</option>
                <option value="responses">OpenAI Responses</option>
                <option value="messages">Anthropic Messages</option>
                <option value="gemini">Gemini GenerateContent</option>
              </select>
            </label>
          )}
          <label>
            {protocol === 'gemini' ? 'Models base URL' : 'HTTPS endpoint'}
            <input
              required
              type="url"
              dir="ltr"
              readOnly={!custom}
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://example.com/v1/chat/completions"
            />
          </label>
          <label>
            Model ID
            <input
              required
              dir="ltr"
              maxLength={180}
              spellCheck={false}
              value={model}
              onChange={(e) => setModel(e.target.value)}
              autoCapitalize="none"
              placeholder="Exact model ID from provider"
            />
          </label>
          <label>
            API key
            <input
              required
              key={endpoint + protocol}
              name="providerCredential"
              type="password"
              autoComplete="off"
              maxLength={2048}
              spellCheck={false}
              dir="ltr"
              autoCapitalize="none"
            />
          </label>
          <p>
            Provider charges and retention policies apply. The endpoint must allow direct browser requests.
            Keys stay out of chat history and Epignosis.
          </p>
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="primary">
            Use for this session
          </button>
        </form>
      )}
    </details>
  )
}
