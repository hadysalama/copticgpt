import { spawnSync } from 'node:child_process'

// The only user-configurable value in the app is the public Epignosis origin.
const tester = 'https://copticgpt-test.vercel.app'
const origin = process.argv.includes('--tester') ? tester : process.env.VITE_API_ORIGIN || ''
if (origin && (!origin.startsWith('https://') || new URL(origin).origin !== origin)) {
  throw Error('VITE_API_ORIGIN must be a plain HTTPS origin without credentials, path or query.')
}
const build = spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'build'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_NATIVE_APP: '1', VITE_API_ORIGIN: origin },
})
if (build.error) throw build.error
process.exitCode = build.status ?? 1
