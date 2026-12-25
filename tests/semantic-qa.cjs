// Optional integration against scripts/offline-chroma.py. Pass SEMANTIC_HOME
// (model/ and venv/), plus SEMANTIC_FILES (pinned assets by manifest path).
// --live instead of SEMANTIC_FILES exercises the original public asset URLs.
// The harness is an isolated Vite build. It never loads the private library.
const { mkdtempSync, cpSync, mkdirSync, symlinkSync, writeFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { resolve, join } = require('node:path')
const { execFileSync } = require('node:child_process')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const express = require('express')
const { chromium, webkit, devices } = require('playwright')
const mobile = process.argv.includes('--mobile')
const semanticFiles = mobile
  ? require('../web/src/semanticAssets.json')
  : require('../web/src/semanticCore.ts').semanticFiles
const wk = process.argv.includes('--webkit')
const live = process.argv.includes('--live')
const files = process.env.SEMANTIC_FILES
const home = process.env.SEMANTIC_HOME
assert(home && (files || live), 'Pass SEMANTIC_HOME and either SEMANTIC_FILES or --live')
const {
  queries: expected,
  passages,
  pack,
} = JSON.parse(
  execFileSync(
    process.env.SEMANTIC_PYTHON || join(home, 'venv/bin/python'),
    ['-B', resolve('tests/semantic-reference.py'), home],
    { encoding: 'utf8' },
  ),
)

function build(site) {
  mkdirSync(join(site, 'scripts'))
  mkdirSync(join(site, 'web/src'), { recursive: true })
  for (const f of [
    'scripts/precache.mjs',
    'scripts/native-assets.mjs',
    'scripts/worker.js',
    'package.json',
    'vite.config.ts',
    'web/index.html',
    'web/public',
    'web/src',
  ]) {
    cpSync(f, join(site, f), { recursive: true })
  }
  symlinkSync(resolve('node_modules'), join(site, 'node_modules'), 'dir')
  writeFileSync(
    join(site, 'web/src/main.tsx'),
    `
   import {createRoot} from 'react-dom/client'
   import {PrivateLibrary} from './PrivateLibrary.tsx'
   import * as search from './semantic.ts'
   import {openModelPack,readModelFile,bundledRuntime} from './modelAssets.ts'
   import {vectorScores,rankRecords} from './libraryIndex.ts'
   import {clearSpeech} from './voiceStorage.ts'
   import './styles.css'
   import './offline.css'
   import './offline-tools.css'
   window.test={...search,clearSpeech,vectorScores,rankRecords,openModelPack,readModelFile,bundledRuntime}
   createRoot(document.getElementById('root')!).render(<PrivateLibrary busy={false} onRead={()=>{}}/>)
   if(!bundledRuntime) navigator.serviceWorker.register('/sw.js')
 `,
  )
  const options = { cwd: site, stdio: 'pipe', env: { ...process.env, VITE_NATIVE_APP: mobile ? '1' : '0' } }
  execFileSync(resolve('node_modules/.bin/vite'), ['build'], options)
  execFileSync(process.execPath, ['scripts/precache.mjs'], options)
}

async function run(page, origin) {
  const faults = []
  const unexpected = []
  let disconnected = false
  page.on('pageerror', (e) => faults.push(e.name))
  await page.route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (
      req.method() === 'GET' &&
      ((url.origin === origin && !url.search && !(disconnected && url.pathname.startsWith('/fixture/'))) ||
        (!disconnected && live && semanticFiles.some((f) => f.url === url.href)))
    )
      return route.continue()
    unexpected.push(req.method())
    return route.abort()
  })
  await page.addInitScript(
    ({ files, live, mobile }) => {
      if (mobile) {
        delete Navigator.prototype.serviceWorker
        Object.defineProperty(window, 'caches', { value: undefined })
      }
      const fetch = window.fetch.bind(window)
      window.requests = []
      window.fetch = (url, opts) => {
        const file = files.indexOf(String(url))
        if (file < 0) return fetch(url, opts)
        window.requests.push(file)
        if (window.corrupt) return Promise.resolve(new Response('invalid'))
        if (window.stall && file === 1)
          return new Promise((_, reject) => {
            opts.signal.addEventListener('abort', () => reject(new DOMException('Canceled', 'AbortError')), {
              once: true,
            })
          })
        return fetch(live ? url : '/fixture/' + file, opts)
      }
    },
    { files: semanticFiles.map((a) => a.url), live, mobile },
  )
  page.setDefaultTimeout(25000)
  await page.goto(origin)
  if (mobile) {
    assert(
      await page.evaluate(
        () => test.bundledRuntime && !navigator.serviceWorker?.controller && !window.caches,
      ),
    )
  } else {
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  }
  const button = (name) => page.getByRole('button', { name })
  assert.equal(await page.evaluate(() => test.semanticReady()), false)
  assert.equal(
    await page.evaluate(() =>
      test.encodeQuestion('Sample').then(
        () => true,
        () => false,
      ),
    ),
    false,
  )
  assert.deepEqual(await page.evaluate(() => window.requests), [])
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    button('Import library from Files').click(),
  ])
  await chooser.setFiles({
    name: 'sample.e5pack',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(pack, 'base64'),
  })
  await page.getByText(/Your books are ready offline/).waitFor()
  await page.evaluate(() => (window.corrupt = true))
  await button(/Download search model/).click()
  await page.getByText(/failed verification/).waitFor()
  await page.evaluate(() => {
    window.corrupt = false
    window.stall = true
  })
  await button(/Download search model/).click()
  await page.waitForFunction(() => window.requests.includes(1))
  await button('Cancel search model download').click()
  await button('Clear partial download').waitFor()
  await page.evaluate(() => (window.stall = false))
  await button(/Resume search model/).click()
  await page.getByText(/search model is ready offline/i).waitFor({ timeout: 180000 })
  assert.equal(await page.evaluate(() => window.requests.filter((i) => i === 0).length), 2)
  await page.evaluate(async () => {
    const cache = await test.openModelPack('coptic-voice-v1', '/runtime/voice-v1/')
    await cache.save({ path: 'sample', size: 4, hash: 'sample' }, new Blob(['test']))
    await test.clearSpeech()
    const reopened = await test.openModelPack('coptic-voice-v1', '/runtime/voice-v1/')
    if (await reopened.has({ path: 'sample', size: 4, hash: 'sample' }))
      throw Error('Clearing voice assets failed.')
  })
  assert(await page.evaluate(() => test.semanticReady()))
  console.log('Install, integrity checking, cancellation and verified-file reuse passed')
  disconnected = true
  if (!mobile) await page.context().setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await button('Remove search model').waitFor()
  const vectors = await page.evaluate(
    async ({ texts, passages }) => {
      const abort = new AbortController()
      const first = test.encodeQuestion(texts[0])
      const skipped = test.encodeQuestion('Queued test', abort.signal).then(
        () => false,
        (e) => e.name === 'AbortError',
      )
      abort.abort()
      const others = texts.slice(1).map((text) => test.encodeQuestion(text))
      const vectors = await Promise.all([first, ...others])
      const table = new Int8Array(passages)
      const matches = vectors.slice(-2).map((vector) => {
        const scores = test.vectorScores(vector, table)
        return test.rankRecords(new Float32Array(scores.length), scores)[0]
      })
      return { vectors: vectors.map((v) => Array.from(v)), aborted: await skipped, matches }
    },
    { texts: expected.map((e) => e.text), passages },
  )
  assert(vectors.aborted)
  let minimum = 1
  for (const [i, vec] of vectors.vectors.entries()) {
    assert.equal(vec.length, 384)
    assert(Math.abs(Math.hypot(...vec) - 1) < 1e-5)
    const dot = vec.reduce((n, v, j) => n + v * expected[i].vector[j], 0)
    assert(dot > 0.99, 'Browser diverged from Python E5 at synthetic case ' + i)
    minimum = Math.min(minimum, dot)
  }
  assert.equal(vectors.matches[0], 1, 'English → Arabic passage')
  assert.equal(vectors.matches[1], 2, 'Arabic → English passage')
  console.log(
    'Compared',
    expected.length,
    'synthetic questions with Python. Lowest cosine',
    minimum.toFixed(6),
  )
  const search = async (text, sample, meaning) => {
    await page.getByLabel('Search my offline books').fill(text)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await page
      .getByText(meaning ? 'Related passages and keyword matches' : 'Keyword matches', { exact: true })
      .waitFor()
    const first = await page.locator('.myBookAnswers summary').first().innerText()
    assert.equal(first, 'Sample ' + sample + ' · p. ' + sample)
  }
  await search(expected.at(-2).text, 2, true)
  await search(expected.at(-1).text, 3, true)
  console.log('IndexedDB import and bidirectional English and Arabic retrieval passed')
  const offline = await page.evaluate(async () => {
    test.releaseSemantic()
    const controller = new AbortController()
    const pending = test.encodeQuestion('Canceled search', controller.signal).then(
      () => false,
      (e) => e.name === 'AbortError',
    )
    controller.abort()
    const speech = await test.openModelPack('coptic-voice-v1', '/runtime/voice-v1/')
    await speech.save({ path: 'sample', size: 6, hash: 'sample' }, new Blob(['intact']))
    if (test.bundledRuntime) {
      const rejected = await test
        .readModelFile('coptic-voice-v1', { path: 'sample', size: 6, hash: 'unexpected' })
        .then(
          () => false,
          () => true,
        )
      return { rejected, canceled: await pending, downloads: window.requests.length }
    }
    const cache = await caches.open('coptic-semantic-v1')
    const script = '/runtime/semantic-v1/transformers.min.js'
    const original = await cache.match(script)
    await cache.put(script, new Response('invalid', { headers: original.headers }))
    const rejected = await fetch(script).then(
      () => false,
      () => true,
    )
    return { rejected, canceled: await pending, downloads: window.requests.length }
  })
  assert.deepEqual(offline, { rejected: true, canceled: true, downloads: 0 })
  await button('Remove search model').click()
  await button(/Download search model/).waitFor()
  assert.equal(await page.evaluate(() => test.semanticReady()), false)
  assert.equal(
    await page.evaluate(async () => {
      if (!test.bundledRuntime) return (await caches.match('/runtime/voice-v1/sample')).text()
      return (await test.readModelFile('coptic-voice-v1', { path: 'sample', size: 6, hash: 'sample' })).text()
    }),
    'intact',
  )
  await search('airplanes', 1, false)
  assert.deepEqual(faults, [])
  assert.deepEqual(unexpected, [])
  console.log('Offline reload, canceled queries, mismatched asset rejection and independent deletion passed')
}
async function main() {
  const site = mkdtempSync(join(tmpdir(), 'coptic-semantic-qa-'))
  let browser, server
  try {
    build(site)
    const app = express()
    app.use((_, res, next) => {
      res.set(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' https: blob:; style-src 'self' 'unsafe-inline'",
      )
      next()
    })
    app.get('/fixture/:id', (req, res) => {
      const file = semanticFiles[Number(req.params.id)]
      if (!file || !files) return res.sendStatus(404)
      res.sendFile(resolve(files, file.path))
    })
    app.use(express.static(join(site, 'dist')))
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    browser = await (wk ? webkit : chromium).launch(
      wk ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {},
    )
    await run(
      await browser.newPage({ ...devices['iPhone 15 Pro Max'], serviceWorkers: mobile ? 'block' : 'allow' }),
      'http://127.0.0.1:' + server.address().port,
    )
  } finally {
    await browser?.close()
    server?.close()
    rmSync(site, { recursive: true, force: true })
  }
}
main().catch((e) => {
  console.error(String(e).slice(0, 450))
  process.exitCode = 1
})
