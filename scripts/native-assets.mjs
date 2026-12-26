import { createHash } from 'node:crypto'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

// Ship an immutable runtime for speech and E5 with the app. These exact files
// are shared with the PWA. Never download new code on a user's phone.
export async function packageRuntime(assets) {
  // Android's resource packager can transparently inflate a .gz asset and
  // drop the suffix. Use the same regular JSON paths in both app bundles.
  const volumes = Array.from({ length: 8 }, (_, index) => 'early-' + index)
  for (const book of ['en', 'ar', 'cop', 'fathers', ...volumes]) {
    const path = 'dist/bible/' + book + '.json'
    const bytes = gunzipSync(await readFile(path + '.gz'))
    JSON.parse(bytes.toString('utf8'))
    await writeFile(path, bytes)
    await unlink(path + '.gz')
  }
  const mirror = process.env.MOBILE_RUNTIME_DIR
  const dir = 'dist/runtime/voice-v1'
  for (const { path, size, hash, url } of assets) {
    if (!/\.(?:m?js|wasm)$/.test(path) || path === 'phonemizer.js') continue
    if (!/^[\w.-]+$/.test(path) || !url.startsWith('https://cdn.jsdelivr.net/npm/'))
      throw Error('Unrecognized native runtime file.')
    let data
    if (mirror) data = await readFile(join(mirror, path))
    else {
      const res = await fetch(url, { signal: AbortSignal.timeout(120000), redirect: 'error' })
      if (!res.ok) throw Error('Could not download ' + path)
      data = new Uint8Array(await res.arrayBuffer())
    }
    if (data.length !== size || createHash('sha256').update(data).digest('hex') !== hash)
      throw Error('Failed native runtime integrity check for ' + path)
    await writeFile(join(dir, path.replace(/\.mjs$/, '.js')), data)
  }
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "connect-src 'self' https: blob:",
    "style-src 'self' 'unsafe-inline'",
    "media-src 'self' blob:",
    "img-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'none'",
  ].join('; ')
  const html = await readFile('dist/index.html', 'utf8')
  const csp = '<meta http-equiv="Content-Security-Policy" content="' + policy + '">'
  await writeFile('dist/index.html', html.replace('<head>', '<head>\n    ' + csp))
}
