import {
  mkdirSync,
  linkSync,
  copyFileSync,
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  statSync,
} from 'node:fs'
import { createHash } from 'node:crypto'

const entries = readdirSync('dist', { recursive: true })
  .filter(
    (name) =>
      !name.startsWith('runtime/') &&
      name !== 'sw.js' &&
      !name.endsWith('.map') &&
      statSync('dist/' + name).isFile(),
  )
  .map((name) => '/' + name.replaceAll('\\', '/'))
  .sort()
const entry = readFileSync('dist/index.html', 'utf8').match(
  /<script\b[^>]*\bsrc=["'](\/assets\/[^"']+\.js)["']/i,
)?.[1]
if (!entry || !entries.includes(entry)) throw Error('Missing CopticGPT entry bundle')
const manifest = JSON.parse(readFileSync('dist/manifest.webmanifest', 'utf8'))
for (const path of ['/apple-touch-icon.png', '/cross.png', ...manifest.icons.map((icon) => icon.src)]) {
  if (!entries.includes(path)) throw Error('Missing app icon ' + path)
}
const worker = readFileSync('scripts/worker.js', 'utf8')
const voiceAssets = JSON.parse(readFileSync('web/src/voiceAssets.json', 'utf8'))
const semanticAssets = [
  ...voiceAssets.filter((asset) => asset.pack === 'runtime'),
  ...JSON.parse(readFileSync('web/src/semanticAssets.json', 'utf8')),
]
const fileMap = (directory, files) =>
  JSON.stringify(
    Object.fromEntries(
      files.map(({ path, size, hash }) => ['/runtime/' + directory + '/' + path, { size, hash }]),
    ),
  )
const voiceFiles = fileMap('voice-v1', voiceAssets)
const semanticFiles = fileMap('semantic-v1', semanticAssets)
const version = createHash('sha256').update(worker).update(voiceFiles).update(semanticFiles)
for (const path of entries) version.update(path).update(readFileSync('dist' + path))
if (process.env.VITE_NATIVE_APP !== '1')
  writeFileSync(
    'dist/sw.js',
    `const assets = ${JSON.stringify(entries)}
const entry = ${JSON.stringify(entry)}
const voiceFiles = ${voiceFiles}
const semanticFiles = ${semanticFiles}
const cacheId = 'coptic-${version.digest('hex').slice(0, 16)}'
` + worker,
  )

// Ship the portable build on demand. It stays out of the default app cache.
mkdirSync('dist/runtime/voice-v1', { recursive: true })
const phonemizer = readFileSync('node_modules/phonemizer/dist/phonemizer.js')
if (
  createHash('sha256').update(phonemizer).digest('hex') !==
  voiceAssets.find((asset) => asset.path === 'phonemizer.js')?.hash
)
  throw Error('The phonemizer differs from the pinned speech runtime.')
writeFileSync('dist/runtime/voice-v1/phonemizer.js', phonemizer)
if (process.env.VITE_NATIVE_APP === '1') {
  const { packageRuntime } = await import('./native-assets.mjs')
  await packageRuntime(voiceAssets)
  // The native LiteRT plugin replaces the 38 MB browser runtime.
  process.exit(0)
}
const optional = 'dist/runtime/litert-0.21.0'
mkdirSync(optional, { recursive: true })
for (const ext of ['js', 'wasm']) {
  const file = 'litertlm_wasm_compat_asyncify_internal.' + ext
  const original = 'node_modules/@litert-lm/core/wasm/' + file
  const target = optional + '/' + file
  if (existsSync(target)) continue
  try {
    linkSync(original, target)
  } catch {
    copyFileSync(original, target)
  }
}
