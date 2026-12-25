// Optional local WebGPU backend. Only installation may fetch the runtime.
// Models enter as local Blobs. No URLs, API keys, tools or remote fallbacks.
const cacheName = 'coptic-litert-0.21.0'
const path = '/runtime/litert-0.21.0/litertlm_wasm_compat_asyncify_internal'
const assets = [
  { ext: '.js', sha: '1e785d81dd0baa8a6a82166eef2ca95c8d7680fdc43651aad0a46519f688775f' },
  { ext: '.wasm', sha: '9f44c0eda1b0fcecb03c0aa99f80d9c7cb7943c233ab6ec03fc9335e60812b18' },
]

async function engineFor(model: Blob, signal: AbortSignal, install = false) {
  signal.throwIfAborted()
  if (!navigator.gpu || !navigator.serviceWorker?.controller || !globalThis.caches)
    throw new Error('LiteRT needs WebGPU and an installed offline cache. Try a compatible browser or GGUF.')
  if (install && !(await navigator.gpu.requestAdapter())) throw new Error('No supported WebGPU adapter.')
  const cache = await caches.open(cacheName)
  for (const { ext, sha } of assets) {
    const url = path + ext
    if (await cache.match(url)) continue
    if (!install) throw new Error('The LiteRT runtime was removed. Reimport the model while online.')
    const response = await fetch(url + '?install=1', {
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      signal,
    })
    if (!response.ok) throw Error('Cannot install the LiteRT runtime.')
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer()))
    if (Array.from(sum, (b) => b.toString(16).padStart(2, '0')).join('') !== sha)
      throw Error('LiteRT integrity check failed.')
    signal.throwIfAborted()
    await cache.put(url, response)
  }
  signal.throwIfAborted()
  const { Engine, getGlobalLiteRtLmPromise, loadLiteRtLm } = await import('@litert-lm/core')
  await (getGlobalLiteRtLmPromise() ?? loadLiteRtLm(new URL(path + '.js', location.origin).href))
  signal.throwIfAborted()
  return Engine.create({ model, maxNumTokens: 2048 })
}

export async function validateLiteRT(model: Blob, signal: AbortSignal) {
  const engine = await engineFor(model, signal, true)
  try {
    signal.throwIfAborted()
    const chat = await engine.createConversation()
    await chat.close()
    signal.throwIfAborted()
  } finally {
    await engine.close()
  }
}

export async function clearLiteRT() {
  if (globalThis.caches) await caches.delete(cacheName)
}

export async function runLiteRT(
  model: Blob,
  messages: Array<{ role: string; content: string }>,
  signal: AbortSignal,
) {
  const engine = await engineFor(model, signal)
  try {
    signal.throwIfAborted()
    const chat = await engine.createConversation({
      systemMessage: messages[0].content,
      initialMessages: messages.slice(1, -1),
      thinkingConfig: { enableThinking: false },
    })
    const cancel = () => chat.cancel()
    signal.addEventListener('abort', cancel, { once: true })
    try {
      signal.throwIfAborted()
      const { content } = await chat.sendMessage(messages.at(-1)!.content.replace(/\s*\/no_think$/, ''))
      signal.throwIfAborted()
      const text =
        typeof content === 'string'
          ? content
          : content?.map((part) => ('text' in part ? part.text : '')).join('')
      const answer = text
        ?.replace(/^[\s\S]*<\/think>/i, '')
        .replace(/<think>[\s\S]*/i, '')
        .trim()
      if (!answer) throw Error('Empty LiteRT response')
      return answer
    } finally {
      signal.removeEventListener('abort', cancel)
      await chat.close()
    }
  } finally {
    await engine.close()
  }
}
