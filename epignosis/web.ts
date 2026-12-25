import { isIP } from 'node:net'
import type { Passage } from './pinecone.ts'

type Site =
  | 'catenabible.com'
  | 'newadvent.org'
  | 'suscopts.org'
  | 'copticchurch.net'
  | 'tasbeha.org'
  | 'copticreader.org'
const online = 'https://mcp.exa.ai/mcp'

// Read search highlights only. No URLs supplied by a model or a page are fetched.
export function webPassages(response: string, site?: Site) {
  const results: Passage[] = []
  const events = response.startsWith('{')
    ? [response]
    : response
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
  for (const event of events) {
    if (!event || event === '[DONE]') continue
    const { result } = JSON.parse(event)
    if (result?.isError || !Array.isArray(result?.content)) continue
    for (const item of result.content) {
      if (item.type !== 'text' || typeof item.text !== 'string') continue
      for (const row of item.text.split(/(?=^Title: )/m)) {
        const match = /^Title: (.+)\r?\nURL: (\S+)\s+([\s\S]+)/.exec(row)
        if (!match || !URL.canParse(match[2])) continue
        const url = new URL(match[2])
        const host = url.hostname.replace(/^www\./, '')
        if (
          url.protocol !== 'https:' ||
          url.port ||
          url.username ||
          url.password ||
          !host.includes('.') ||
          isIP(host) ||
          /\.(?:localhost|local|internal|test)$/.test(host) ||
          (site && host !== site) ||
          (site === 'newadvent.org' && !url.pathname.startsWith('/fathers/'))
        )
          continue
        const text = match[3].replace(/\s+/g, ' ').slice(0, 1400)
        if (text.length < 55 || results.some((p) => p.url === url.href)) continue
        const title = match[1].replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 140)
        results.push({ source: 'Web · ' + host + ' · ' + title, text, url: url.href })
        if (results.length === 4) return results
      }
    }
  }
  return results
}

export async function webSearch(query: string, signal: AbortSignal, site?: Site) {
  const keywords = query
    .replace(/\bsite:\S+|https?:\/\/\S+|\S+@\S+|\+?\d[\d ()-]{8,}\d/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)
  if (!keywords) return []
  const response = await fetch(online, {
    redirect: 'error',
    method: 'POST',
    signal: AbortSignal.any([signal, AbortSignal.timeout(7500)]),
    headers: { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'web_search_exa',
        arguments: {
          query: site
            ? 'site:' + site + (site === 'newadvent.org' ? '/fathers/' : '') + ' ' + keywords
            : keywords,
          numResults: 4,
          contextMaxCharacters: 5400,
        },
      },
    }),
  })
  if (!response.ok || !response.body) throw new Error('Search unavailable')
  const reader = response.body.getReader()
  let body = ''
  const decoder = new TextDecoder()
  try {
    while (body.length < 128000) {
      const { done, value } = await reader.read()
      if (done) return webPassages(body + decoder.decode(), site)
      body += decoder.decode(value, { stream: true })
    }
    throw new Error('Oversize results')
  } finally {
    await reader.cancel()
  }
}
