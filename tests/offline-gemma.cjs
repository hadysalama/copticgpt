// Optional integration test. GGUF_FIXTURE must point to the unmodified Q3_K_S
// from the Gemma 4 E2B-IT card, or QAT UD-Q2_K_XL for --e4b.
// Default: install, reload offline, generate and remove. --restart closes the
// browser first. --session uses the file directly, so it cannot survive reload.
// --diagnostics prints resource counts. Point TMPDIR at a filesystem with
// room for browser storage and the temporary copies created during inference.
// --expect-opfs checks that one full model file survives and is then removed.
const { chromium, webkit, devices } = require('playwright')
const { resolve } = require('node:path')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const express = require('express')
const { offlineCatalog } = require('../web/src/offlineCatalog.ts')
const { statSync, statfsSync, mkdtempSync, rmSync } = require('node:fs')
const { tmpdir, freemem } = require('node:os')
const file = process.env.GGUF_FIXTURE
const session = process.argv.includes('--session')
const wk = process.argv.includes('--webkit')
const e4b = process.argv.includes('--e4b')
const diagnostics = process.argv.includes('--diagnostics')
const restart = process.argv.includes('--restart')
const expectOPFS = process.argv.includes('--expect-opfs')
assert(!(session && (restart || expectOPFS)), 'Choose either a session-only file or persistent storage.')
const entry = offlineCatalog.find((m) =>
  e4b
    ? m.family?.id === 'gemma-4-e4b' && m.file.endsWith('-UD-Q2_K_XL.gguf')
    : m.family?.id === 'gemma-4-e2b' && m.file.endsWith('-Q3_K_S.gguf'),
)
assert(file && statSync(file).size === entry.size, 'Set GGUF_FIXTURE to ' + entry.file)
async function main() {
  const userDir = restart ? mkdtempSync(resolve(tmpdir(), 'coptic-gemma-')) : ''
  let browser, page
  const serverApp = express()
  let modelRequests = 0
  serverApp.get('/api/status', (_, res) => res.json({ index: 'guides', model: null }))
  serverApp.post('/api/qa', (_, res) => res.sendStatus(204))
  serverApp.get('/fixture', (_, res) => {
    modelRequests++
    res.set('Cache-Control', 'no-store')
    res.sendFile(resolve(file))
  })
  serverApp.use(express.static(resolve(process.env.PWA_DIST || 'dist')))
  const server = serverApp.listen(0, '127.0.0.1')
  let timer, resources
  const errors = []
  const start = Date.now()
  async function checkStorage(stage, expected) {
    if (diagnostics) {
      console.log(stage, await page.evaluate(async () => navigator.storage?.estimate?.().catch(() => null)))
    }
    if (!expectOPFS) return
    const count = await page.evaluate(async (size) => {
      async function matchingFiles(dir) {
        let files = 0
        for await (const handle of dir.values()) {
          if (handle.kind === 'directory') files += await matchingFiles(handle)
          else if ((await handle.getFile()).size === size) files++
        }
        return files
      }
      return matchingFiles(await navigator.storage.getDirectory())
    }, entry.size)
    assert.equal(count, expected, stage + ' OPFS file count')
    console.log(stage, 'matching OPFS files', count)
  }
  async function launch(offline) {
    browser = await (wk ? webkit : chromium).launchPersistentContext(userDir, {
      ...devices['iPhone 15 Pro Max'],
      ...(wk && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {}),
      offline,
    })
    page = await browser.newPage()
    if (diagnostics) {
      const profile = () => {
        const tmp = statfsSync(tmpdir())
        console.log(
          'Resources',
          Math.round((Date.now() - start) / 1000) + 's',
          'free RAM MiB',
          Math.round(freemem() / 2 ** 20),
          'free tmp MiB',
          Math.round((tmp.bavail * tmp.bsize) / 2 ** 20),
        )
      }
      profile()
      resources ??= setInterval(profile, 10000)
      page.on('worker', (worker) => {
        console.log('Worker started')
        profile()
        worker.once('close', () => {
          console.log('Worker closed')
          profile()
        })
      })
      if (!wk && browser.browser()) {
        const cdp = await browser.browser().newBrowserCDPSession()
        cdp.on('Target.targetCrashed', ({ status, errorCode }) =>
          console.log('Target failure', status, errorCode),
        )
        await cdp.send('Target.setDiscoverTargets', { discover: true })
      }
    }
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => errors.push(e.name))
    page.on('crash', () => console.log('Renderer crashed'))
    await page.addInitScript(
      (path) => {
        const original = window.fetch
        window.fetch = (url, opts) => original(String(url) === path ? '/fixture' : url, opts)
      },
      'https://huggingface.co/' + entry.repo + '/resolve/' + entry.revision + '/' + entry.file,
    )
  }
  try {
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    await launch(false)
    const button = (name) => page.getByRole('button', { name, exact: true })
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => navigator.serviceWorker.ready)
    console.log(
      wk ? 'WebKit' : 'Chromium',
      'storage',
      await page.evaluate(async () => navigator.storage?.estimate?.().catch(() => null)),
    )
    if (e4b) await page.getByLabel('On-device model').selectOption(entry.hash)
    else await button('Explore Gemma 4 E2B-IT · 2.45 GB').click()
    assert.equal(await page.getByLabel('On-device model').inputValue(), entry.hash)
    if (session) {
      const [picker] = await Promise.all([page.waitForEvent('filechooser'), button('Use from Files').click()])
      await picker.setFiles(file)
    } else await button('Download model').click()
    timer = setInterval(
      async () =>
        console.log(
          'Setup',
          await page
            .locator('.offlineModel [role=status], .offlineMeter span')
            .allTextContents()
            .catch(() => []),
        ),
      20000,
    )
    await page.waitForFunction(
      () => {
        const s = document.querySelector('.offlineModel [role=status]')
        return (
          !s ||
          (/not enough|could not|unavailable|failed|exceed|interrupted|try again/i.test(s.textContent) &&
            !document.querySelector('.offlineMeter'))
        )
      },
      undefined,
      { timeout: 420000 },
    )
    clearInterval(timer)
    assert.equal(
      await page
        .locator('.offlineModel [role=status]')
        .allTextContents()
        .then((v) => v.join('')),
      '',
    )
    assert.equal(modelRequests, session ? 0 : 1)
    console.log('Verified installation and load')
    await checkStorage('Installed', 1)
    if (restart) {
      await browser.close()
      console.log('Reopening the same profile offline')
      await launch(true)
      await page.goto(origin, { waitUntil: 'domcontentloaded' })
    } else {
      await browser.setOffline(true)
      if (!session) await page.reload({ waitUntil: 'domcontentloaded' })
    }
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    await button('CopticGPT Offline').waitFor()
    if (!session) await checkStorage('Restored', 1)
    await page
      .getByLabel('Ask a question')
      .fill('Which of Matthew, Mark and Luke comes first in Bible order? Reply with a single name.')
    await button('Send question').click()
    const reply = page.locator('article .prose').first()
    await reply.waitFor({ timeout: 270000 })
    const text = await reply.innerText()
    assert(/Matthew/i.test(text), 'Expected the name of the first Gospel')
    assert(!/study guide|<think>|<\|channel/i.test(text), 'Unexpected fallback or unfiltered output')
    assert.equal(modelRequests, session ? 0 : 1)
    assert.deepEqual(errors, [])
    console.log(
      session
        ? 'Offline answer from device file passed'
        : restart
          ? 'Offline answer after restart passed'
          : 'Offline answer after reload passed',
    )
    await button('Open menu').click()
    await button('Settings').click()
    if (session) {
      await button('Close file').click()
      await page.locator('dialog').getByRole('button', { name: 'Download model', exact: true }).waitFor()
    } else {
      await button('Remove model').click()
      await page.locator('dialog').getByText('Offline model removed.').waitFor()
      await checkStorage('Removed', 0)
    }
  } finally {
    clearInterval(timer)
    clearInterval(resources)
    await browser?.close()
    server.close()
    if (userDir) rmSync(userDir, { recursive: true, force: true, maxRetries: 3 })
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
