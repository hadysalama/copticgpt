// Opt-in, local Qwen3 0.6B Q4_K_M regression for a VITE_NATIVE_APP=1 build.
// GGUF_FIXTURE=/path/to/model.gguf PWA_DIST=/path/to/dist TMPDIR=/tmp \
//   node tests/mobile-gguf.cjs [--webkit | --chromium] [--arabic] [--idb] [--diagnostics]
// --idb forces the IndexedDB path by making OPFS unavailable for this test only.
// Fast storage regression without a model or build:
//   node tests/mobile-gguf.cjs --tail-only [--webkit | --chromium]
// Both engines run serially by default. Only the Capacitor host and the two
// network origins are simulated. Model transfer, storage and inference are real.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { mkdtempSync, rmSync, statSync, readFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { resolve } = require('node:path')

const tailOnly = process.argv.includes('--tail-only')
if (!tailOnly && (!process.env.GGUF_FIXTURE || !process.env.PWA_DIST)) {
  console.log('Skipped mobile GGUF test. Supply GGUF_FIXTURE and PWA_DIST to opt in.')
  process.exit(0)
}
const { chromium, webkit, devices } = require('playwright')
const express = require('express')
const { offlineCatalog } = require('../web/src/offlineCatalog.ts')
const model = offlineCatalog.find((item) => item.file === 'Qwen3-0.6B-Q4_K_M.gguf')
const fixture = process.env.GGUF_FIXTURE && resolve(process.env.GGUF_FIXTURE)
const dist = process.env.PWA_DIST && resolve(process.env.PWA_DIST)
const modelURL = 'https://huggingface.co/' + model.repo + '/resolve/' + model.revision + '/' + model.file
const button = (page, name) => page.getByRole('button', { name, exact: true })

function init({ ios, modelURL, idb, diagnostics }) {
  if (ios)
    Object.defineProperty(window, 'webkit', {
      configurable: true,
      value: { messageHandlers: { bridge: {} } },
    })
  else window.androidBridge = {}
  const counter = (window.ggufTest = { workers: 0, failures: [] })
  if (idb && window.FileSystemFileHandle)
    Object.defineProperty(FileSystemFileHandle.prototype, 'createWritable', { value: undefined })
  if (diagnostics) {
    const stats = (counter.storage = { writes: 0, puts: 0, errors: [] })
    for (const [constructor, methods] of [
      [window.FileSystemFileHandle, ['createWritable', 'getFile']],
      [window.FileSystemWritableFileStream, ['write', 'close']],
    ]) {
      for (const name of methods) {
        if (!constructor?.prototype[name]) continue
        const original = constructor.prototype[name]
        constructor.prototype[name] = async function (...args) {
          try {
            const result = await original.apply(this, args)
            if (name === 'write') stats.writes++
            if (name === 'getFile') stats.fileSize = result.size
            return result
          } catch (error) {
            stats.errors.push([name, error.name, error.message.slice(0, 120)])
            throw error
          }
        }
      }
    }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      stats.puts++
      this.transaction.addEventListener('abort', () =>
        stats.errors.push(['idb', this.transaction.error?.name]),
      )
      return put.apply(this, args)
    }
  }
  window.Capacitor = {
    PluginHeaders: [
      {
        name: 'App',
        methods: [
          { name: 'addListener', rtype: 'callback' },
          { name: 'removeListener', rtype: 'promise' },
        ],
      },
      {
        name: 'CopticLiteRT',
        methods: [
          { name: 'status', rtype: 'promise' },
          { name: 'generate', rtype: 'promise' },
        ],
      },
    ],
    nativeCallback(plugin, method) {
      if (plugin !== 'App' || method !== 'addListener') counter.failures.push('Unexpected native callback')
      return crypto.randomUUID()
    },
    async nativePromise(plugin, method) {
      if (plugin === 'App' && method === 'removeListener') return
      if (plugin === 'CopticLiteRT' && method === 'status') return { installed: false }
      counter.failures.push('Unexpected native call')
      throw new Error('Only browser GGUF inference is allowed')
    },
  }
  // Redirect just the pinned model fetch to a streamed file on the loopback
  // origin. The production downloader still verifies the size and SHA-256.
  const fetch = window.fetch.bind(window)
  window.fetch = (input, init) => fetch(String(input) === modelURL ? '/fixture' : input, init)
  const Worker = window.Worker
  window.Worker = new Proxy(Worker, {
    construct(target, args) {
      if (String(args[0]).startsWith('blob:')) counter.workers++
      return Reflect.construct(target, args)
    },
  })
  document.addEventListener('securitypolicyviolation', (event) =>
    counter.failures.push(event.effectiveDirective),
  )
}

async function storage(page) {
  return page.evaluate(async () => {
    const metadata = await new Promise((resolve, reject) => {
      const request = indexedDB.open('copticgpt.offline', 1)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const store = db.transaction('models').objectStore('models')
        const model = store.get('qwen')
        const count = store.count()
        store.transaction.onabort = () => reject(store.transaction.error)
        store.transaction.oncomplete = () => {
          const row = model.result
          db.close()
          resolve({
            count: count.result,
            hash: row?.hash,
            size: row?.model.size,
            runtime: row?.runtime?.byteLength || row?.runtime?.size,
            opfs: row?.model.storage === 'opfs',
          })
        }
      }
    })
    const files = []
    const root = await navigator.storage?.getDirectory?.().catch(() => undefined)
    const dir = await root?.getDirectoryHandle('copticgpt-models-v1').catch(() => undefined)
    if (dir) for await (const item of dir.values()) files.push((await item.getFile()).size)
    return { ...metadata, files }
  })
}

// Some WebKit versions write the entire backing buffer of a short typed-array
// view. Run the app's own storage implementation and check the boundary bytes
// of the actual reopened file, not just the expected length in its metadata.
async function checkTail(page) {
  const result = await page.evaluate(async () => {
    const { saveModel, readModel, restoreModel, removeModel } = await import('/offlineStore.js')
    const block = 4 * 1024 * 1024
    const signal = new AbortController().signal
    async function* parts() {
      yield new Uint8Array(block).fill(0xaa)
      yield Uint8Array.from({ length: 13 }, (_, i) => i + 1)
    }
    try {
      await saveModel({ hash: 'tail-test', version: 'test' }, parts(), block + 13, signal, () => {})
      const stored = await readModel()
      const { model } = await restoreModel(stored, signal)
      const tail = new Uint8Array(await model.slice(block - 1).arrayBuffer())
      return { file: stored.model.storage, size: model.size, bytes: [...tail] }
    } finally {
      await removeModel()
    }
  })
  assert.equal(result.file, 'opfs', 'This check requires a browser with writable OPFS')
  assert.equal(result.size, 4 * 1024 * 1024 + 13)
  assert.deepEqual(result.bytes, [0xaa, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
  const removed = await storage(page)
  assert.deepEqual(removed.files, [])
  assert.equal(removed.count, 0)
  console.log('Verified 4 MiB + 13 byte OPFS length, boundary bytes and removal.')
}

async function answer(page, question) {
  const previous = await page.locator('article .prose').count()
  const before = await page.evaluate(() => window.ggufTest.workers)
  const started = Date.now()
  await page.getByLabel('Ask a question').fill(question)
  await button(page, 'Send question').click()
  await page.waitForFunction(
    (n) =>
      document.querySelectorAll('article .prose').length > n || document.querySelector('.error[role=alert]'),
    previous,
    { timeout: 240000 },
  )
  assert.equal(
    await page.locator('.error[role=alert]').count(),
    0,
    await page
      .locator('.error[role=alert]')
      .allTextContents()
      .then((t) => t.join(' ')),
  )
  const response = page.locator('article').last()
  const text = (await response.locator('.prose').innerText()).trim()
  assert(
    text && !/model returned no answer|matching study guide|<think>|<\|channel/i.test(text),
    'Missing or unfiltered model answer',
  )
  assert.equal(await response.locator('h3 small').innerText(), 'Offline')
  assert.match(await response.locator('.sources').innerText(), /Sixth Hour/)
  assert((await page.evaluate(() => window.ggufTest.workers)) > before, 'No new GGUF inference worker')
  console.log('Synthetic answer (' + Math.round((Date.now() - started) / 1000) + 's):', text.slice(0, 160))
  return text
}

async function test(engine) {
  const ios = engine === webkit
  const platform = ios ? 'ios' : 'android'
  const app = express()
  const failures = []
  let transfers = 0
  let runtimes = 0
  let context
  if (tailOnly) {
    const { stripTypeScriptTypes } = require('node:module')
    const source = stripTypeScriptTypes(
      readFileSync(resolve(__dirname, '../web/src/offlineStore.ts'), 'utf8'),
    )
    app.get('/', (_, res) => res.type('html').send('<!doctype html><title>OPFS test</title>'))
    app.get('/offlineStore.js', (_, res) => res.type('js').send(source))
  } else {
    app.get('/fixture', (_, res) => {
      transfers++
      res.set('Cache-Control', 'no-store')
      res.sendFile(fixture)
    })
    app.use(express.static(dist))
  }
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const profile = mkdtempSync(resolve(tmpdir(), 'coptic-mobile-gguf-'))
  const origin = 'http://127.0.0.1:' + server.address().port
  async function launch() {
    context = await engine.launchPersistentContext(resolve(profile, 'browser'), {
      ...devices[ios ? 'iPhone 15 Pro Max' : 'Pixel 7'],
      locale: 'en-US',
      serviceWorkers: 'block',
      ...(ios && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {}),
      env: {
        PATH: process.env.PATH,
        LANG: 'C.UTF-8',
        HOME: profile,
        // WebKit can leave a temporary OPFS write stream behind even on failure.
        TMPDIR: profile,
        XDG_CACHE_HOME: resolve(profile, 'cache'),
        XDG_DATA_HOME: resolve(profile, 'data'),
        XDG_CONFIG_HOME: resolve(profile, 'config'),
      },
    })
    await context.route('**/*', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const headers = { 'Access-Control-Allow-Origin': origin }
      if (url.pathname === '/api/status' && request.method() === 'GET')
        return route.fulfill({ headers, json: { index: 'guides', model: null } })
      if (url.pathname === '/api/qa' && request.method() === 'POST')
        return route.fulfill({ headers, status: 204 })
      if (request.method() === 'GET' && url.origin === origin && !url.pathname.startsWith('/api/')) {
        if (url.pathname.endsWith('.wasm')) runtimes++
        return route.continue()
      }
      failures.push('Unexpected network request')
      return route.abort()
    })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => failures.push(e.name))
    page.on('crash', () => failures.push('Browser page crashed'))
    if (!tailOnly)
      await page.addInitScript(init, {
        ios,
        modelURL,
        idb: process.argv.includes('--idb'),
        diagnostics: process.argv.includes('--diagnostics'),
      })
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    if (tailOnly) return page
    await button(page, 'CopticGPT Offline').waitFor()
    assert.equal(await page.evaluate(() => window.Capacitor.getPlatform()), platform)
    assert.equal(await page.evaluate(() => !!navigator.serviceWorker?.controller), false)
    return page
  }
  console.log(engine.name(), tailOnly ? 'checking storage tail' : 'starting local packaged GGUF test')
  try {
    let page = await launch()
    if (tailOnly) {
      await checkTail(page)
      assert.deepEqual(failures, [])
      return
    }
    await page.getByLabel('On-device model').selectOption(model.hash)
    await button(page, 'Download model').click()
    await page.waitForFunction(
      () => {
        const status = document.querySelector('.offlineModel [role=status]')
        return (
          !status ||
          (!document.querySelector('.offlineMeter') &&
            /failed|unable|enough|storage|could not|interrupted|unavailable|try again/i.test(
              status.textContent,
            ))
        )
      },
      undefined,
      { timeout: 180000 },
    )
    if (process.argv.includes('--diagnostics')) {
      console.log(
        'Storage diagnostics',
        await page.evaluate(async () => ({
          ...window.ggufTest.storage,
          estimate: await navigator.storage.estimate(),
        })),
      )
    }
    assert.deepEqual(await page.locator('.offlineModel [role=status]').allTextContents(), [])
    const saved = await storage(page)
    assert.equal(saved.hash, model.hash)
    assert.equal(saved.size, model.size)
    if (process.argv.includes('--idb')) assert.equal(saved.opfs, false)
    assert(saved.runtime > 0)
    assert.equal(saved.count, saved.opfs ? 1 : Math.ceil(model.size / (4 * 1024 * 1024)) + 1)
    assert.deepEqual(saved.files, saved.opfs ? [model.size] : [])
    assert.equal(transfers, 1)
    assert.equal(runtimes, 1)
    assert.deepEqual(await page.evaluate(() => window.ggufTest.failures), [])
    console.log(engine.name(), 'verified', model.size, 'bytes in', saved.opfs ? 'OPFS' : 'IndexedDB')
    await context.close()
    page = await launch()
    assert.deepEqual(await storage(page), saved)
    await button(page, 'Open menu').click()
    await button(page, 'Settings').click()
    await page
      .locator('dialog .offlineModel')
      .getByText(/Installed · Qwen3 0.6B/)
      .waitFor()
    await button(page.locator('dialog'), 'Close').click()
    await context.setOffline(true)
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    const english = await answer(
      page,
      'At what time is the Sixth Hour prayer? Answer with the time in one short sentence.',
    )
    assert.match(english, /\b(?:noon|midday|mid-day|12(?::00)?)\b/i, 'Expected noon in the English answer')
    if (process.argv.includes('--arabic')) {
      const arabic = await answer(page, 'متى نصلي صلاة الساعة السادسة؟ أجب بالعربية في جملة قصيرة.')
      console.log('Arabic quality probe', {
        arabic: /[أ-ي]/.test(arabic),
        noon: /ظهر|منتصف النهار|الثانية عش|١٢|12/.test(arabic),
      })
    }
    await button(page, 'Open menu').click()
    await button(page, 'Settings').click()
    await button(page.locator('dialog'), 'Remove ' + model.name).click()
    await page.locator('dialog .offlineModel').getByText('Offline model removed.').waitFor()
    const removed = await storage(page)
    assert.equal(removed.count, 0)
    assert.deepEqual(removed.files, [])
    assert.equal(transfers, 1)
    assert.equal(runtimes, 1)
    assert.deepEqual(await page.evaluate(() => window.ggufTest.failures), [])
    assert.deepEqual(failures, [])
    console.log(engine.name(), 'restart, inference and removal passed')
  } finally {
    await context?.close()
    server.closeAllConnections()
    server.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function main() {
  assert(
    !process.argv.includes('--webkit') || !process.argv.includes('--chromium'),
    'Select one engine or neither.',
  )
  if (!tailOnly) {
    assert.equal(statSync(fixture).size, model.size, 'GGUF_FIXTURE must be Qwen3 0.6B Q4_K_M')
    assert.match(
      readFileSync(resolve(dist, 'index.html'), 'utf8'),
      /Content-Security-Policy/i,
      'Use a packaged native build',
    )
  }
  if (!process.argv.includes('--webkit')) await test(chromium)
  if (!process.argv.includes('--chromium')) await test(webkit)
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
