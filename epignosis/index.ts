import { loadCredentials } from './credentials.ts'
import { createApp } from './api.ts'
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3000)
createApp(loadCredentials(process.env)).listen(port, host, () =>
  console.log('Epignosis listening on http://' + host + ':' + port),
)
