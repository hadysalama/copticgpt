import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { Pinecone } from '@pinecone-database/pinecone'
import type { StudyDocument } from './groups.ts'

export function writer(env: NodeJS.ProcessEnv) {
  const { PINECONE_INDEX: name, PINECONE_NAMESPACE: namespace, PINECONE_API_KEY: apiKey } = env
  if (!name || !apiKey || !namespace || namespace === '__default__')
    throw new Error('Set credentials, index and a named namespace')
  const pc = new Pinecone({ apiKey, maxRetries: 2 })
  const index = pc.index({ name, namespace })
  mkdirSync('.local', { recursive: true, mode: 0o700 })
  const target = createHash('sha256')
    .update(JSON.stringify([name, namespace]))
    .digest('hex')
  const journal = '.local/documents-' + target + '.log'
  const done = new Set(existsSync(journal) ? readFileSync(journal, 'utf8').trim().split('\n') : [])
  async function list() {
    const ids = new Set<string>()
    // Content IDs begin with a hexadecimal book digest. Reading disjoint
    // prefixes in parallel shortens verification without downloading texts.
    const prefixes = Array.from('0123456789abcdef')
    async function read() {
      while (prefixes.length) {
        const prefix = prefixes.shift()!
        let paginationToken: string | undefined
        do {
          const page = await index.documents.list({ prefix, limit: 100, paginationToken })
          for (const item of page.documents) ids.add(item._id)
          paginationToken = page.pagination?.next
        } while (paginationToken)
      }
    }
    await Promise.all(Array.from({ length: 4 }, () => read()))
    const total = (await index.describeIndexStats()).namespaces?.[namespace!]?.recordCount ?? 0
    if (ids.size !== total)
      throw new Error('Pinecone count differs from listed IDs. Wait for indexing or use a clean namespace.')
    return ids
  }
  async function upload(records: StudyDocument[], remote?: Set<string>) {
    const todo = records.filter((r) => !(remote ?? done).has(r._id))
    let offset = 0,
      sent = 0,
      tokens = 0,
      paused = 0,
      failed = false
    async function work() {
      while (!failed && offset < todo.length) {
        const documents = todo.slice(offset, offset + 64)
        offset += 64
        for (let retry = 0; !failed; retry++) {
          if (paused > Date.now()) await sleep(paused - Date.now())
          if (failed) return
          try {
            const result = await index.documents.upsert({ documents })
            if (result.upsertedCount !== documents.length) throw new Error('Incomplete batch')
            tokens += result.usage?.embedTotalTokens ?? 0
            appendFileSync(journal, documents.map((d) => d._id + '\n').join(''), { mode: 0o600 })
            sent += documents.length
            if (sent % 1024 === 0 || sent === todo.length)
              console.log(new Date().toISOString(), { sent, total: todo.length, tokens })
            break
          } catch (error) {
            const { status, message } = error as { status?: number; message?: string }
            const monthly = /month|billing cycle/i.test(message ?? '')
            if (monthly || retry >= 6 || ![429, 500, 502, 503, 504].includes(status ?? 0)) {
              failed = true
              throw new Error(
                'Pinecone upload interrupted (' +
                  (status ?? 'unknown') +
                  (monthly ? ' monthly quota' : '') +
                  '). Use --resume after checking the project.',
              )
            }
            const delay = status === 429 ? (/second/i.test(message ?? '') ? 3000 : 61000) : 2000 * (retry + 1)
            if (paused < Date.now()) console.log('Waiting', delay / 1000, 'seconds after', status)
            paused = Date.now() + delay
          }
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, () => work()))
    console.log({ uploaded: sent, skipped: records.length - sent, embeddingTokens: tokens })
  }
  return { list, upload }
}
