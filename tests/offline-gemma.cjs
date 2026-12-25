// Optional integration test. GGUF_FIXTURE must point to the unmodified Q3_K_S
// from the Gemma 4 E2B-IT card, or QAT UD-Q2_K_XL for --e4b.
const { chromium, webkit, devices } = require('playwright')
const { resolve } = require('node:path')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const express = require('express')
const { offlineCatalog } = require('../web/src/offlineCatalog.ts')
const { statSync } = require('node:fs')
const file = process.env.GGUF_FIXTURE
const session = process.argv.includes('--session')
const wk = process.argv.includes('--webkit')
const e4b = process.argv.includes('--e4b')
const entry = offlineCatalog.find((m) =>
  e4b
    ? m.family?.id === 'gemma-4-e4b' && m.file.endsWith('-UD-Q2_K_XL.gguf')
    : m.family?.id === 'gemma-4-e2b' && m.file.endsWith('-Q3_K_S.gguf'),
)
assert(file && statSync(file).size === entry.size, 'Set GGUF_FIXTURE to ' + entry.file)
async function main() {
  const browser = await (wk ? webkit : chromium).launchPersistentContext('', {
    ...devices['iPhone 15 Pro Max'],
    ...(wk && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {}),
  })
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
  let timer
  try {
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    const page = await browser.newPage()
    page.setDefaultTimeout(20000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    page.on('crash', () => console.log('Renderer crashed'))
    await page.addInitScript(
      (path) => {
        const original = window.fetch
        window.fetch = (url, opts) => original(String(url) === path ? '/fixture' : url, opts)
      },
      'https://huggingface.co/' + entry.repo + '/resolve/' + entry.revision + '/' + entry.file,
    )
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
    await page.context().setOffline(true)
    if (!session) await page.reload({ waitUntil: 'domcontentloaded' })
    await button('CopticGPT Offline').waitFor()
    await page
      .getByLabel('Ask a question')
      .fill('Which of Matthew, Mark and Luke comes first in Bible order? Reply with a single name.')
    await button('Send question').click()
    const reply = page.locator('article .prose').first()
    await reply.waitFor({ timeout: 270000 })
    const text = await reply.innerText()
    assert.match(text, /Matthew/i)
    assert.doesNotMatch(text, /study guide|<think>|<\|channel/i)
    assert.equal(modelRequests, session ? 0 : 1)
    assert.deepEqual(errors, [])
    console.log(session ? 'Offline answer from device file passed' : 'Offline answer after reload passed')
    await button('Open menu').click()
    await button('Settings').click()
    if (session) {
      await button('Close file').click()
      await page.locator('dialog').getByRole('button', { name: 'Download model', exact: true }).waitFor()
    } else {
      await button('Remove model').click()
      await page.locator('dialog').getByText('Offline model removed.').waitFor()
    }
  } finally {
    clearInterval(timer)
    await browser.close()
    server.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
