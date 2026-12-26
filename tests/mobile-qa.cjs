// Run after a VITE_API_ORIGIN=https://copticgpt-test.vercel.app mobile build:
// PWA_DIST=dist node tests/mobile-qa.cjs [--android | --ios]
// Tests the real WebView client and workers against a simulated Capacitor
// bridge, without any native SDK, device, credentials or actual model.
const { chromium, webkit, devices } = require('playwright')
const { gzipSync } = require('node:zlib')
const { resolve } = require('node:path')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const express = require('express')
const zip = require('jszip')
const { qaBatch } = require('../epignosis/qa.ts')

const api = process.env.VITE_API_ORIGIN || 'https://copticgpt-test.vercel.app'
const limit = 512 * 1024
const library = (() => {
  // Use legal JSON whitespace and uncompressed DEFLATE blocks so this small
  // two-title fixture exercises both a full read and a trailing partial read.
  const rows = [{ format: 'epignosis-library-v1', titles: 2, records: 12, passages: 12 }]
  for (let i = 0; i < 12; i++)
    rows.push({
      title: i % 2 ? 'Practice' : 'Prayer',
      body: i === 1 ? 'Practice gentleness.' : 'A short prayer.',
      locations: ['p. ' + (i + 1)],
      topics: 'Reflections',
    })
  return gzipSync(rows.map((row) => JSON.stringify(row).padEnd(42000)).join('\n'), { level: 0 })
})()
assert(library.length > limit && library.length < 2 * limit)

function installBridge({ platform, size }) {
  // Capacitor's own platform detection, registration and proxy wrappers run
  // normally. Only the host-provided methods and plugin headers are emulated.
  if (platform === 'android') window.androidBridge = {}
  else
    Object.defineProperty(window, 'webkit', {
      value: { messageHandlers: { bridge: {} } },
      configurable: true,
    })
  const handlers = new Map()
  let sequence = 0
  let pending = sessionStorage.getItem('qa.opened') ? undefined : 'initial'
  let delayedRead, delayedAnswer, delayedImport, playing
  const state = (window.qaBridge = {
    calls: [],
    reads: [],
    finished: [],
    saves: [],
    spoken: [],
    failures: [],
    availability: 'disabled',
    holdImport: false,
    cancelNextSave: false,
    offer(id) {
      pending = id
      for (const h of handlers.values()) if (h.event === 'available') h.callback({})
    },
    back() {
      for (const h of [...handlers.values()]) if (h.event === 'backButton') h.callback({})
    },
    background() {
      const key = platform === 'ios' ? 'pause' : 'appStateChange'
      for (const h of [...handlers.values()]) if (h.event === key) h.callback({ isActive: false })
    },
    releaseRead() {
      delayedRead()
    },
  })
  const fail = () => {
    state.failures.push('Invalid bridge call')
    throw Error('Invalid bridge call')
  }
  document.addEventListener('securitypolicyviolation', (event) => {
    state.failures.push('CSP violation ' + event.effectiveDirective)
  })
  const methods = {
    App: ['addListener', 'removeListener'],
    OfflineLibrary: ['addListener', 'removeListener', 'pending', 'read', 'finish'],
    CopticLiteRT: ['status', 'pick', 'generate', 'cancel', 'unload', 'remove'],
    CopticFiles: ['saveFile'],
    CopticSpeech: ['speak', 'languages', 'stop'],
  }
  if (platform === 'ios') {
    methods.CopticSystemAI = ['status', 'prepare', 'generate', 'cancel', 'unload']
    if (sessionStorage.getItem('qa.available')) state.availability = 'ready'
  }
  const installation = () =>
    sessionStorage.getItem('qa.installed')
      ? { installed: true, name: 'private-test-gemma-4-e2b-it.litertlm', size: 2450000000 }
      : { installed: false }
  window.Capacitor = {
    PluginHeaders: Object.entries(methods).map(([name, list]) => ({
      name,
      methods: list.map((name) => ({ name, rtype: name === 'addListener' ? 'callback' : 'promise' })),
    })),
    nativeCallback(plugin, method, options, callback) {
      if (method !== 'addListener') fail()
      const id = String(++sequence)
      handlers.set(id, { event: options.eventName, callback })
      return id
    },
    async nativePromise(plugin, method, options) {
      if (method === 'removeListener') {
        handlers.delete(options.callbackId)
        return
      }
      const call = plugin + '.' + method
      state.calls.push(call)
      switch (call) {
        case 'CopticSystemAI.status':
          return { state: state.availability }
        case 'CopticSystemAI.prepare':
          return fail() // Only iOS may manage this model.
        case 'CopticSystemAI.generate':
          if (
            state.availability !== 'ready' ||
            !options.system?.includes('CopticGPT') ||
            !options.prompt?.includes('system-mock') ||
            Object.keys(options).sort().join() !== 'prompt,system'
          )
            fail()
          if (options.prompt.includes('pause-test'))
            return new Promise((resolve) => {
              delayedAnswer = resolve
            })
          return { text: '<think>suppressed-marker</think>\nBuilt-in answer confirmed.' }
        case 'CopticSystemAI.cancel':
          delayedAnswer?.({ text: 'late-reply-marker' })
          delayedAnswer = undefined
          return
        case 'CopticSystemAI.unload':
          return
        case 'CopticSpeech.languages':
          return { languages: ['en', 'ar'] }
        case 'CopticSpeech.speak':
          if (
            playing ||
            options.language !== 'en' ||
            options.text !== 'Local answer confirmed.' ||
            options.speed !== 1
          )
            fail()
          state.spoken.push(options.id)
          return new Promise((resolve) => {
            playing = { id: options.id, resolve }
          })
        case 'CopticSpeech.stop':
          if (options.id !== playing?.id) fail()
          playing.resolve({ completed: false })
          playing = undefined
          return
        case 'OfflineLibrary.pending':
          return pending ? { id: pending, name: 'example.jsonl.gz', size } : {}
        case 'OfflineLibrary.read': {
          const { id, offset, length } = options
          if (id !== pending || length > 524288 || length <= 0 || offset < 0 || offset + length > size) fail()
          state.reads.push(options)
          if (id === 'aborted')
            await new Promise((resolve) => {
              delayedRead = resolve
            })
          if (id === 'truncated') return { base64: 'AQ==' }
          return { base64: await window.fixtureSlice(offset, length) }
        }
        case 'OfflineLibrary.finish':
          if (options.id !== pending) fail()
          state.finished.push(pending)
          sessionStorage.setItem('qa.opened', '1')
          pending = undefined
          return
        case 'CopticLiteRT.status':
          return installation()
        case 'CopticLiteRT.pick':
          if (state.holdImport) {
            if (delayedImport) fail()
            return new Promise((resolve, reject) => {
              delayedImport = () => {
                if (platform === 'ios') reject(Error('Installation canceled.'))
                else resolve({ installed: false })
              }
            })
          }
          if (installation().installed) return { installed: false } // Cancel a replacement.
          sessionStorage.setItem('qa.installed', '1')
          return installation()
        case 'CopticLiteRT.generate':
          // These turns run with history disabled. Never record a prompt.
          if (options.prompt.includes('Earlier answer:')) fail()
          if (
            !installation().installed ||
            !options.system?.trim() ||
            !options.prompt?.includes('mock-request') ||
            Object.keys(options).sort().join() !== 'prompt,system'
          )
            fail()
          if (options.prompt.includes('pause-test'))
            return new Promise((resolve) => {
              delayedAnswer = resolve
            })
          return { text: '<think>suppressed-marker</think>\nLocal answer confirmed.' }
        case 'CopticLiteRT.cancel':
          if (delayedImport) {
            delayedImport()
            delayedImport = undefined
            state.holdImport = false
            return
          }
          delayedAnswer?.({ text: 'late-reply-marker' })
          return
        case 'CopticLiteRT.remove':
          sessionStorage.removeItem('qa.installed')
          return
        case 'CopticLiteRT.unload':
          return
        case 'CopticFiles.saveFile':
          if (state.cancelNextSave) {
            state.cancelNextSave = false
            return { saved: false }
          }
          state.saves.push(options)
          return { saved: true }
        default:
          fail()
      }
    },
  }
}

async function test(platform, origin) {
  const ios = platform === 'ios'
  const browser = await (ios ? webkit : chromium).launch(
    ios && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {},
  )
  try {
    const ctx = await browser.newContext({
      ...devices[ios ? 'iPhone 15 Pro Max' : 'Pixel 7'],
      viewport: ios ? { width: 430, height: 932 } : { width: 360, height: 740 },
      locale: 'en-US',
      serviceWorkers: 'block',
    })
    const errors = []
    let statuses = 0
    let reports = 0
    let releaseStatus
    const firstStatus = new Promise((resolve) => {
      releaseStatus = resolve
    })
    await ctx.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.href === api + '/api/qa' && request.method() === 'POST') {
        if (!qaBatch.safeParse(request.postDataJSON()).success) errors.push('Unexpected diagnostic fields')
        reports++
        return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': origin } })
      }
      if (url.href === api + '/api/status' && request.method() === 'GET') {
        statuses++
        if (statuses === 1) await firstStatus
        return route.fulfill({
          headers: { 'Access-Control-Allow-Origin': origin },
          json: { index: 'guides', model: null, stage: 'tester' },
        })
      }
      if (
        url.origin === origin &&
        request.method() === 'GET' &&
        !/^\/(api|runtime)\//.test(url.pathname) &&
        !/\.(gguf|litertlm|onnx|wasm)$/i.test(url.pathname)
      )
        return route.continue()
      errors.push('Unexpected network request')
      return route.abort()
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(25000)
    page.on('pageerror', (err) => errors.push(err.name))
    page.on('download', () => errors.push('Unexpected browser download'))
    await page.exposeFunction('fixtureSlice', (offset, length) =>
      library.subarray(offset, offset + length).toString('base64'),
    )
    await page.addInitScript(installBridge, { platform, size: library.length })
    const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
    const dialog = page.locator('dialog[open]')
    const close = () => button('Close', dialog).click()
    const offer = page.getByRole('region', { name: 'Open library' })
    const books = page.getByRole('region', { name: 'Imported books' })
    const offerAgain = async (id) => {
      await close()
      await page.evaluate((id) => window.qaBridge.offer(id), id)
      await offer.waitFor()
    }
    const checkReads = async (expected, finished) => {
      assert.deepEqual(await page.evaluate(() => window.qaBridge.reads), expected)
      assert.deepEqual(await page.evaluate(() => window.qaBridge.finished), finished)
    }
    const assertClean = async () => {
      assert.deepEqual(errors, [])
      assert.deepEqual(await page.evaluate(() => window.qaBridge.failures), [])
      assert(
        await page.evaluate(
          () =>
            !/(suppressed-marker|late-reply-marker|private-test-gemma)/i.test(
              document.body.innerText + JSON.stringify(localStorage) + JSON.stringify(sessionStorage),
            ),
        ),
        'Internal response or file name escaped the bridge',
      )
    }

    await page.goto(origin)
    await offer.waitFor()
    assert.equal(await page.evaluate(() => window.Capacitor.getPlatform()), platform)
    await offer.getByText('example.jsonl.gz').waitFor()
    if (/^https:\/\/copticgpt-(dev|test)\.vercel\.app$/.test(api)) {
      const report = page.waitForRequest((r) => r.url() === api + '/api/qa' && r.method() === 'POST')
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
      await report
    }
    const responseReady = page.waitForResponse((r) => r.url() === api + '/api/status')
    releaseStatus()
    await responseReady
    await checkReads([], [])
    await button('Import on this device', offer).click()
    await books.getByText('Your books are ready offline.').waitFor()
    const complete = [
      { id: 'initial', offset: 0, length: limit },
      { id: 'initial', offset: limit, length: library.length - limit },
    ]
    await checkReads(complete, ['initial'])
    await offerAgain('declined')
    await button('Cancel', offer).click()
    await books.waitFor()
    await checkReads(complete, ['initial', 'declined'])
    await offerAgain('aborted')
    await button('Replace my offline library', offer).click()
    await page.waitForFunction(() => window.qaBridge.reads.length === 3)
    await button('Cancel library import', books).click()
    await books.getByText('Import canceled.').waitFor()
    const partial = [...complete, { id: 'aborted', offset: 0, length: limit }]
    await checkReads(partial, ['initial', 'declined', 'aborted'])
    await offerAgain('truncated')
    // A canceled provider reply must not release or invalidate the new offer.
    await page.evaluate(() => window.qaBridge.releaseRead())
    await button('Replace my offline library', offer).click()
    await books.getByText(/Could not open the library/).waitFor()
    const attempts = [...partial, { id: 'truncated', offset: 0, length: limit }]
    await checkReads(attempts, ['initial', 'declined', 'aborted', 'truncated'])
    await books.getByLabel('Search my offline books').fill('gentleness')
    await button('Search', books).click()
    await books.locator('.myBookAnswers details summary').first().click()
    await books.getByText('Practice gentleness.', { exact: true }).waitFor()
    await offerAgain('dismissed')
    if (ios) await close()
    else await page.evaluate(() => window.qaBridge.back())
    await dialog.waitFor({ state: 'hidden' })
    await checkReads(attempts, ['initial', 'declined', 'aborted', 'truncated', 'dismissed'])
    await assertClean()
    console.log(platform, 'explicit import, bounded reads, cancellation and retained local search passed')

    const settings = async () => {
      await button('Open menu').click()
      await button('Settings', page.locator('aside')).click()
    }
    await button('CopticGPT Offline').waitFor()
    assert(statuses > 0, 'Build with VITE_API_ORIGIN configured')
    assert(await page.evaluate(() => window.qaBridge.calls.includes('CopticLiteRT.status')))
    await button('Offline guide & tools').click()
    await dialog.getByRole('button', { name: /Google AI Edge Gallery/ }).click()
    await dialog.locator('summary').filter({ hasText: 'Get a LiteRT model' }).click()
    const links = dialog.locator('.modelReferences[open] > a')
    assert((await links.count()) >= 3)
    assert(await links.evaluateAll((rows) => rows.every((row) => row.offsetHeight >= 44)))
    await close()
    await button('Choose .litertlm from Files').click()
    await settings()
    const remove = button('Remove Gemma 4 E2B · LiteRT', dialog)
    await remove.waitFor()
    await button('Replace LiteRT model', dialog).click()
    await page.waitForFunction(
      () => window.qaBridge.calls.filter((call) => call === 'CopticLiteRT.pick').length === 2,
    )
    await remove.waitFor()
    await page.evaluate(() => {
      window.qaBridge.holdImport = true
    })
    await button('Replace LiteRT model', dialog).click()
    await button('Cancel import', dialog).click()
    await dialog.getByText('Import canceled. Your previous model is still available.').waitFor()
    assert.equal(await page.evaluate(() => window.qaBridge.holdImport), false)
    assert(await remove.isEnabled())
    await close()
    await assertClean()
    await page.reload()
    await button('CopticGPT Offline').waitFor()
    await settings()
    await remove.waitFor()
    // A reply preference for online generation must not change the voice
    // used for an English offline answer.
    const language = dialog.getByLabel('AI reply language')
    assert(await language.evaluate((el) => el.clientWidth > 220))
    await language.selectOption('es')
    await close()
    const send = async (text) => {
      await page.getByLabel('Ask a question').fill(text)
      await button('Send question').click()
    }
    await send('mock-request pause-test')
    await page.waitForFunction(() => window.qaBridge.calls.includes('CopticLiteRT.generate'))
    await button('Stop').click()
    await page.waitForFunction(
      () => window.qaBridge.calls.filter((call) => call === 'CopticLiteRT.cancel').length === 1,
    )
    assert.equal(await page.locator('article .prose').count(), 0)
    await send('mock-request final')
    const response = page.locator('article .prose')
    await response.waitFor()
    assert(
      (await response.textContent()) === 'Local answer confirmed.',
      'Expected the filtered native answer',
    )
    await assertClean()
    console.log(platform, 'model picker, reload, cancellation and answer filtering passed')
    const sentBeforeReading = reports
    await button('Read aloud').click()
    await page.waitForFunction(() => window.qaBridge.spoken.length === 1)
    await button('Pause reading').click()
    await button('Resume reading').click()
    await page.waitForFunction(() => window.qaBridge.spoken.length === 2)
    await page.evaluate(() => window.qaBridge.background())
    await button('Read aloud').waitFor()
    assert.equal(new Set(await page.evaluate(() => window.qaBridge.spoken)).size, 2)
    assert.equal(
      await page.evaluate(() => window.qaBridge.calls.filter((c) => c === 'CopticSpeech.stop').length),
      2,
    )
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    assert.equal(reports, sentBeforeReading)
    await assertClean()
    console.log(
      platform,
      'device voice pause, replay, background stop and offline diagnostics isolation passed',
    )
    const office = page.locator('article .createDocument')
    await office.locator('summary').click()
    await office.locator('.exportFormats button').filter({ hasText: '.docx' }).click()
    await office.getByText('Document saved.').waitFor()
    const saved = await page.evaluate(() => window.qaBridge.saves)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].name, 'CopticGPT.docx')
    assert.equal(saved[0].mimeType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    const file = await zip.loadAsync(saved[0].base64, { base64: true, checkCRC32: true })
    const xml = await file.file('word/document.xml').async('string')
    assert(
      xml.includes('Local answer confirmed.') &&
        !/suppressed-marker|late-reply-marker|private-test-gemma/.test(xml),
    )
    await settings()
    await button('How to use CopticGPT inside ChatGPT & Claude', dialog).click()
    await button('Claude', dialog).click()
    await page.evaluate(() => {
      window.qaBridge.cancelNextSave = true
    })
    const saveSkill = button('Download CopticGPT ZIP', dialog)
    await saveSkill.click()
    await dialog.getByText('CopticGPT ZIP save canceled.', { exact: true }).waitFor()
    await saveSkill.click()
    await dialog.getByText('CopticGPT ZIP saved.', { exact: true }).waitFor()
    const archives = await page.evaluate(() =>
      window.qaBridge.saves.filter((item) => item.name.endsWith('.zip')),
    )
    assert.equal(archives.length, 1)
    assert.equal(archives[0].name, 'copticgpt.zip')
    assert.equal(archives[0].mimeType, 'application/zip')
    const archive = await zip.loadAsync(archives[0].base64, { base64: true, checkCRC32: true })
    assert(Object.keys(archive.files).some((name) => name.endsWith('SKILL.md')))
    await close()
    await assertClean()
    console.log(platform, 'ZIP save cancellation, retry and native archive verified')
    await send('mock-request another question')
    await page.locator('article .prose').nth(1).waitFor()
    await assertClean()
    await settings()
    assert(!(await page.evaluate(() => window.qaBridge.calls.some((c) => c.startsWith('CopticSystemAI.')))))
    const systemChoice = dialog.locator('option[value="device-system"]')
    assert.equal(await systemChoice.count(), ios ? 1 : 0)
    if (ios) {
      await dialog.getByLabel('On-device model').selectOption('device-system')
      await dialog.getByText(/Turn on Apple Intelligence/).waitFor()
      await remove.waitFor()
      await page.evaluate(() => {
        window.qaBridge.availability = 'downloading'
      })
      await button('Check again', dialog).click()
      await dialog.getByText(/Your device is preparing/).waitFor()
      await page.evaluate(() => {
        window.qaBridge.availability = 'ready'
        sessionStorage.setItem('qa.available', '1')
      })
      await button('Check again', dialog).click()
      await button('Use Apple Intelligence', dialog).click()
      await button('Stop using Apple Intelligence', dialog).waitFor()
      await close()
      await page.reload()
      await button('CopticGPT Offline').waitFor()
      await page.waitForFunction(() => window.qaBridge.calls.includes('CopticSystemAI.status'))
      await send('system-mock pause-test')
      await page.waitForFunction(() => window.qaBridge.calls.includes('CopticSystemAI.generate'))
      await button('Stop').click()
      await page.waitForFunction(() => window.qaBridge.calls.includes('CopticSystemAI.cancel'))
      await send('system-mock question')
      await page.locator('article .prose').getByText('Built-in answer confirmed.', { exact: true }).waitFor()
      await assertClean()
      await settings()
      await button('Stop using Apple Intelligence', dialog).click()
      await remove.waitFor()
      await page.waitForFunction(() => window.qaBridge.calls.includes('CopticSystemAI.unload'))
      assert(!(await page.evaluate(() => window.qaBridge.calls.includes('CopticLiteRT.remove'))))
      console.log(
        platform,
        'built-in model readiness, activation, offline reply, cancellation and switch back passed',
      )
    }
    await remove.click()
    await dialog.getByText('Offline model removed.').waitFor()
    assert(await page.evaluate(() => window.qaBridge.calls.includes('CopticLiteRT.remove')))
    await assertClean()
    await page.reload()
    await button('Choose .litertlm from Files').waitFor()
    await assertClean()
    console.log(platform, 'DOCX native save, model removal and network isolation passed')
    for (const [question, expectation] of [
      ['John 1:1', /Word/],
      ['١ يوحنا ٥:١٦', /يوحنا 5:16/],
      ['Read 1 John 5:16 in Coptic', /ⲈϢⲰⲠ/],
      ['Compare John 1:1 in English, Arabic and Coptic', /ϦⲈⲚ ⲦⲀⲢⲬⲎ/],
      ['Fathers on 1 John 5:16', /cross-references/],
    ]) {
      const responses = page.locator('article .prose')
      const before = await responses.count()
      await send(question)
      await responses.nth(before).waitFor()
      assert.match(await responses.nth(before).textContent(), expectation)
    }
    const sources = page.locator('article').last().locator('.sources>div')
    assert.equal(await sources.count(), 17)
    assert.equal(await sources.locator('a[href^="https://ccel.org/"]').count(), 16)
    assert.match(await sources.last().textContent(), /World English Bible/)
    await assertClean()
    assert.equal(
      await page.evaluate(async () => (await document.fonts.load('16px Coptic', 'ⲠⲒⲤⲀϪⲒ')).length),
      1,
    )
    console.log(
      platform,
      'three packaged Bible editions, bundled Coptic font and 16 patristic references passed',
    )
    // Reload in simulated airplane mode, keeping the packaged assets on loopback.
    await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }))
    await page.reload()
    await button('CopticGPT Offline').waitFor()
    assert.equal(await button('Reconnect').count(), 0)
    await send('John 1:1')
    await page.locator('article .prose').first().waitFor()
    const width = ios ? 932 : 740
    await page.setViewportSize({ width, height: ios ? 430 : 360 })
    const menu = button('Open menu')
    await menu.click()
    assert(await page.locator('main').evaluate((el) => el.inert))
    assert(await button('Close sidebar').evaluate((el) => el === document.activeElement))
    await page.keyboard.press('Escape')
    assert(await menu.evaluate((el) => el === document.activeElement))
    await page.getByLabel('Ask a question').fill('A longer draft.\n'.repeat(8))
    await page.setViewportSize({ width, height: ios ? 262 : 210 })
    assert(await button('Send question').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
    assert(await page.locator('.scroll').evaluate((el) => el.clientHeight > 40))
    await assertClean()
    console.log(platform, 'landscape navigation focus and reduced-height composer passed')
  } finally {
    await browser.close()
  }
}

async function main() {
  assert(!(process.argv.includes('--ios') && process.argv.includes('--android')), 'Omit flags to run both')
  const app = express()
  app.use(express.static(resolve(process.env.PWA_DIST || 'dist')))
  const server = app.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    if (!process.argv.includes('--ios')) await test('android', origin)
    if (!process.argv.includes('--android')) await test('ios', origin)
  } finally {
    server.closeAllConnections()
    server.close()
  }
}
main().catch((err) => {
  console.error(err.stack?.slice(0, 900))
  process.exitCode = 1
})
