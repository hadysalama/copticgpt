// Run after a web build with the Playwright setup in docs/ANDROID.md.
// All requests are intercepted. Two pages share only the test browser's storage.
const assert = require('node:assert/strict')
const { resolve } = require('node:path')
const { chromium, webkit, devices } = require('playwright')
const dist = resolve(process.env.PWA_DIST || 'dist')
const origin = 'https://recovery-qa.invalid'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const input = (page) => page.getByLabel('Ask a question')
const chats = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('coptic.chats') || '[]'))

async function exercise(engine) {
  const browser = await engine.launch(
    engine === webkit && process.env.WEBKIT_EXECUTABLE
      ? { executablePath: process.env.WEBKIT_EXECUTABLE }
      : {},
  )
  try {
    const context = await browser.newContext({ ...devices['iPhone 15 Pro Max'], serviceWorkers: 'block' })
    const errors = []
    const model = 'test/fictional:free'
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== origin) {
        errors.push('unexpected external request')
        return route.abort()
      }
      if (url.pathname === '/api/status')
        return route.fulfill({
          json: { index: 'guides', model, models: [{ id: model, name: 'Test', reasoning: false }] },
        })
      if (url.pathname === '/api/qa') return route.fulfill({ status: 204 })
      assert.equal(route.request().method(), 'GET')
      const file = resolve(dist, url.pathname === '/' ? 'index.html' : '.' + url.pathname)
      assert(file.startsWith(dist + '/'))
      return route.fulfill({ path: file })
    })
    await context.addInitScript(() => {
      const local = window.fetch
      window.sent = 0
      window.stopped = 0
      window.fetch = async (url, options) => {
        if (url !== '/api/ask') return local(url, options)
        window.sent++
        const { question } = JSON.parse(options.body)
        const result = { kind: 'AI', question, answer: 'Response to ' + question, sources: [] }
        if (question === 'invalid JSON answer') return Response.json({ ...result, sources: null })
        if (question === 'invalid stream answer') delete result.sources
        const stream = new ReadableStream({
          start(controller) {
            const write = (event) =>
              controller.enqueue(new TextEncoder().encode(JSON.stringify(event) + '\n'))
            if (question.startsWith('pause')) {
              write({ evidence: { sources: ['Synthetic source'] } })
              options.signal.addEventListener('abort', () => {
                window.stopped++
                controller.error(new DOMException('Stopped', 'AbortError'))
              })
            } else {
              write({ result })
              controller.close()
            }
          },
        })
        return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson' } })
      }
    })
    async function open() {
      const page = await context.newPage()
      page.on('pageerror', (error) => errors.push(error.message))
      page.setDefaultTimeout(6000)
      await page.goto(origin, { waitUntil: 'domcontentloaded' })
      await button(page, 'CopticAgent').waitFor()
      return page
    }
    async function send(page, question) {
      await input(page).fill(question)
      await button(page, 'Send question').click()
      if (question.startsWith('pause')) await page.locator('.pendingSources').waitFor()
      else if (question.startsWith('invalid')) await page.locator('[role=alert]').waitFor()
      else await page.getByText('Response to ' + question, { exact: true }).waitFor()
    }
    async function settings(page) {
      await button(page, 'Open menu').click()
      await button(page, 'Settings').click()
    }
    async function clear(page) {
      await settings(page)
      await button(page, 'Clear chats and saved answers').click()
      await button(page, 'Clear chats and bookmarks').click()
    }
    async function network(page, connected) {
      const ready = connected ? page.waitForResponse((r) => r.url() === origin + '/api/status') : null
      await page.evaluate((online) => {
        Object.defineProperty(navigator, 'onLine', { value: online, configurable: true })
        window.dispatchEvent(new Event(online ? 'online' : 'offline'))
      }, connected)
      await ready
      await button(page, 'CopticGPT Offline').waitFor()
    }
    const a = await open()
    await send(a, 'old subject')
    await button(a, 'Save answer').click()
    const b = await open()
    await button(b, 'Open menu').click()
    await button(b, 'old subject').click()
    await send(b, 'pause old chat')
    await clear(a)
    await b.waitForFunction(() => window.stopped === 1)
    await send(b, 'fresh subject')
    await button(b, 'Save answer').click()
    assert.deepEqual(
      (await chats(a)).map((c) => c.turns.map((t) => t.question)),
      [['fresh subject']],
    )
    assert.equal(await a.evaluate(() => JSON.parse(localStorage.getItem('coptic.saved')).length), 1)
    await settings(a)
    await a.getByRole('switch', { name: 'Keep chat history on this device' }).click()
    await button(a, 'Close').click()
    await send(b, 'ephemeral subject')
    await clear(a)
    await settings(a)
    await a.getByRole('switch', { name: 'Keep chat history on this device' }).click()
    await send(b, 'still ephemeral')
    assert(await b.getByText('Response to ephemeral subject', { exact: true }).isVisible())
    assert.deepEqual(await chats(a), [])
    await b.reload({ waitUntil: 'domcontentloaded' })
    await button(b, 'CopticAgent').waitFor()
    assert(!(await b.locator('body').innerText()).includes('ephemeral'))
    await a.close()

    for (const malformed of ['invalid JSON answer', 'invalid stream answer']) {
      await send(b, malformed)
      assert.equal(await input(b).inputValue(), malformed)
      assert.match(await b.locator('[role=alert]').innerText(), /interrupted/)
      assert.equal(await b.locator('article').count(), 0)
    }
    await input(b).fill('draft before disconnect')
    await network(b, false)
    await network(b, true)
    assert.equal(await input(b).inputValue(), 'draft before disconnect')
    assert.equal(await b.evaluate(() => window.sent), 2)
    await button(b, 'CopticGPT Offline').click()
    await b.locator('.modeOption').first().click()
    await send(b, 'pause when disconnected')
    await network(b, false)
    await b.waitForFunction(() => window.stopped === 1)
    await network(b, true)
    assert.equal(await input(b).inputValue(), 'pause when disconnected')
    assert.equal(await b.evaluate(() => window.sent), 3)
    await b.getByText('Synthetic source', { exact: true }).waitFor()
    await input(b).fill('1 John 5:16')
    await button(b, 'Send question').click()
    await b.locator('article .prose').filter({ hasText: '1 John 5:16' }).waitFor()
    assert.equal(await b.evaluate(() => window.sent), 3)
    await b.close()
    const restricted = await open()
    // Some private browser sessions deny both reads and writes.
    await restricted.evaluate(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Storage unavailable', 'SecurityError')
        },
      })
    })
    await clear(restricted)
    await send(restricted, 'memory only')
    assert.deepEqual(errors, [])
    console.log(
      engine.name(),
      'cross-tab clearing, session privacy, malformed replies, disconnect and offline retry passed',
    )
  } finally {
    await browser.close()
  }
}
exercise(chromium)
  .then(() => exercise(webkit))
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
