import { Pinecone } from '@pinecone-database/pinecone'
import { loadCredentials } from '../epignosis/credentials.ts'

const name = process.env.PINECONE_INDEX || 'epignosis'
const apiKey = loadCredentials(process.env, true).PINECONE_API_KEY
if (!apiKey) throw new Error('Pinecone key missing')
const pc = new Pinecone({ apiKey })
try {
  const existing = (await pc.indexes.list()).indexes?.some((i) => i.name === name)
  if (existing) throw new Error('Index already exists')
  const created = await pc.indexes.create({
    name,
    schema: {
      fields: {
        body: { type: 'string', fullTextSearch: {} },
        topics: { type: 'string', embed: { model: 'multilingual-e5-large' } },
      },
    },
    deployment: { deploymentType: 'managed', cloud: 'aws', region: 'us-east-1' },
    waitUntilReady: true,
  })
  console.log(created.name, created.status, created.schema.fields)
} catch (error) {
  const e = error as Error & { status?: number }
  console.error(e.name, e.status ?? 'Cannot create index. Check the project and index name.')
  process.exitCode = 1
}
