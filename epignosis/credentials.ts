import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Resolve credentials only in the server process or an explicit upload.
export function loadCredentials(env: NodeJS.ProcessEnv, upload = false) {
  const directory = join(homedir(), '.config', 'copticgpt')
  function fromFile(name: string) {
    const path = join(directory, name + '.key')
    return existsSync(path) ? readFileSync(path, 'utf8').trim() : undefined
  }
  return {
    ...env,
    PINECONE_API_KEY:
      env.PINECONE_API_KEY || (upload || env.PINECONE_INDEX ? fromFile('pinecone') : undefined),
    OPENROUTER_API_KEY: upload ? undefined : env.OPENROUTER_API_KEY || fromFile('openrouter'),
  }
}
