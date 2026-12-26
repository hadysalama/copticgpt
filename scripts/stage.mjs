// npm run stage                     Publish the tester preview.
// npm run stage -- --dev             Publish the developer preview.
// npm run stage -- --promote <url>  Check an existing preview before updating its alias.
import { spawnSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const project = 'copticgpt'
const scope = 'personaldev99'
const dev = process.argv.includes('--dev')
const tier = dev ? 'dev' : 'tester'
const stage = dev ? 'copticgpt-dev.vercel.app' : 'copticgpt-test.vercel.app'
const root = fileURLToPath(new URL('..', import.meta.url))
const cli = process.env.VERCEL_CLI || 'vercel'

function command(executable, args, capture = true) {
  const result = spawnSync(executable, args, {
    cwd: root,
    stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'],
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(`${args[0]} failed. Stopping staging checks.`)
  return result.stdout?.trim()
}

function vercel(...args) {
  return command(cli, [...args, '--scope', scope, '--non-interactive'])
}

function json(output) {
  try {
    return JSON.parse(output)
  } catch {
    throw Error('Expected Vercel CLI JSON output. Check the CLI version and project link.')
  }
}

function previewURL(value) {
  if (
    !/^https:\/\/copticgpt-[a-z0-9-]+-personaldev99\.vercel\.app\/?$/.test(value) ||
    ['copticgpt-test.vercel.app', 'copticgpt-dev.vercel.app'].includes(new URL(value).hostname)
  ) {
    throw Error('Expected a CopticGPT preview deployment URL for personaldev99.')
  }
  return new URL(value).origin
}

function validateFiles(files) {
  if (!Array.isArray(files) || !files.length) throw Error('The preview dry run returned no files.')
  const rootFile =
    /^(package(-lock)?\.json|tsconfig\.json|(vite|capacitor)\.config\.ts|README\.md|\.vercelignore|vercel\.json)$/
  const source =
    /^(web\/(src|public)\/|epignosis\/|api\/|scripts\/)[\w.\[\]@/-]+\.(tsx?|m?js|css|html|json|json\.gz|png|webp|webmanifest|svg|ico|woff2?|wasm)$/
  for (const { path } of files) {
    if (
      typeof path !== 'string' ||
      (!rootFile.test(path) &&
        path !== 'web/index.html' &&
        path !== 'web/public/fonts/NotoSansCoptic-Regular.ttf' &&
        path !== 'web/public/fonts/OFL.txt' &&
        (!source.test(path) || /\/\.|\.env|\.(key|pdf|txt|sqlite\w*|zip|pem|p12|docx)\b/i.test(path)))
    ) {
      throw Error('Unexpected file in the preview. Review the deployment allowlist and .vercelignore.')
    }
  }
  for (const required of ['package.json', 'web/index.html', 'web/src/main.tsx', 'vercel.json']) {
    if (!files.some((file) => file.path === required)) throw Error(`Preview is missing ${required}.`)
  }
  console.log(`Validated ${files.length} preview files.`)
}

function deploy() {
  command('npm', ['test'], false)
  command('npm', ['run', 'build'], false)
  const flags = ['deploy', '--environment', 'preview', '--yes', '--env', 'COPTIC_STAGE=' + tier]
  validateFiles(json(vercel(...flags, '--dry')).files)
  const output = vercel(...flags)
  if (!output.startsWith('{')) return previewURL(output)
  const result = json(output)
  return previewURL(result.deployment?.url ?? result.url)
}

async function anonymous(origin, path, type) {
  const response = await fetch(origin + path, {
    credentials: 'omit',
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  })
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (response.status !== 200 || mime !== type) {
    throw Error(`${origin}${path} failed anonymous check (HTTP ${response.status}, expected ${type}).`)
  }
  return response
}

async function smoke(origin) {
  const [page, api, image] = await Promise.all([
    anonymous(origin, '/', 'text/html').then((r) => r.text()),
    anonymous(origin, '/api/status', 'application/json').then((r) => r.json()),
    anonymous(origin, '/cross.png', 'image/png').then((r) => r.arrayBuffer()),
  ])
  const entry = page.match(/<script\b[^>]*\bsrc=["'](\/assets\/[^"']+\.js(?:\?[^"']*)?)["']/i)?.[1]
  if (!/<title>\s*CopticGPT\s*<\/title>/i.test(page) || !entry)
    throw Error(`Unexpected app shell on ${origin}.`)
  if (api?.name !== 'Epignosis' || !api.index || api.stage !== tier)
    throw Error(`Unexpected status on ${origin}.`)
  if (Buffer.from(image).subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw Error(`Invalid cross.png on ${origin}.`)
  }
  return entry
}

async function main(args) {
  if (args.length && (args.length !== 2 || args[0] !== '--promote')) {
    throw Error('Usage: npm run stage [-- --dev] [--promote <preview-url>]')
  }
  const supplied = args.length ? previewURL(args[1]) : null
  const linked = json(vercel('project', 'inspect', '--json'))
  if (linked.name !== project || linked.owner?.slug !== scope) {
    throw Error(`Link this directory to ${scope}/${project} before staging.`)
  }
  const preview = supplied ?? deploy()
  const info = json(vercel('inspect', preview, '--json'))
  if (
    info.name !== project ||
    info.target !== 'preview' ||
    info.readyState !== 'READY' ||
    info.url !== new URL(preview).hostname ||
    !info.id
  ) {
    throw Error('Only a ready, canonical CopticGPT preview deployment may be staged.')
  }

  console.log(`Checking anonymous access to ${preview}`)
  const entry = await smoke(preview)
  // This is a preview alias assignment. Never run the CLI production promotion command.
  vercel('alias', 'set', preview, stage)
  const origin = 'https://' + stage
  for (let attempt = 1; ; attempt++) {
    try {
      if ((await smoke(origin)) !== entry || json(vercel('inspect', origin, '--json')).id !== info.id) {
        throw Error('The staging alias does not yet serve the selected preview.')
      }
      console.log(`Verified ${tier} preview at ${origin}`)
      return
    } catch (error) {
      if (attempt >= 5) throw error
      await wait(2000)
    }
  }
}

main(process.argv.slice(2).filter((a) => a !== '--dev')).catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
