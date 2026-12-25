import { Pinecone } from '@pinecone-database/pinecone'
import { loadCredentials } from '../epignosis/credentials.ts'

try {
  const apiKey = loadCredentials(process.env, true).PINECONE_API_KEY
  if (!apiKey) throw new Error('Missing key')
  const pc = new Pinecone({ apiKey })
  const { indexes } = await pc.indexes.list()
  console.log(
    JSON.stringify(
      indexes?.map(({ name, schema, status }) => ({
        name,
        fields: schema.fields,
        ready: status.ready,
      })),
      null,
      2,
    ),
  )
} catch (error) {
  console.error('Could not list Pinecone indexes.', error instanceof Error ? error.name : 'Unknown error')
  process.exitCode = 1
}
