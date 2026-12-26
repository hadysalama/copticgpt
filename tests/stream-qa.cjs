// After npm run build, use the optional Playwright setup from docs/ANDROID.md.
// Run node tests/stream-qa.cjs. Only local assets and synthetic data are used.
const { chromium, webkit, devices } = require('playwright')
const assert = require('node:assert/strict')
const { resolve } = require('node:path')
const dist = resolve(process.env.PWA_DIST || 'dist')
const origin = 'https://coptic-qa.invalid'
const requestId = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const model = 'synthetic/model:free'
const status = { index: 'pinecone', model, models: [{ id: model, name: 'Test model', reasoning: false }] }

async function main() {
  const browser = process.argv.includes('--webkit')
    ? await webkit.launch({ executablePath: process.env.WEBKIT_EXECUTABLE })
    : await chromium.launch()
  try {
    const context = await browser.newContext({ ...devices['iPhone 15 Pro Max'], serviceWorkers: 'block' })
    const errors = []
    const reports = []
    let checks = 0
    let offline = false
    const cold = Promise.withResolvers()
    await context.route('**/*', async (route) => {
      const req = route.request()
      const { origin: target, pathname } = new URL(req.url())
      if (target === origin && pathname === '/api/qa' && req.method() === 'POST') {
        return route.fulfill({ status: 204 })
      }
      if (target === origin && pathname === '/api/report' && req.method() === 'POST') {
        reports.push(req.postDataJSON())
        return route.fulfill({ status: 204 })
      }
      if (target !== origin || req.method() !== 'GET') {
        errors.push('Unexpected request ' + pathname)
        return route.abort()
      }
      if (pathname === '/api/status') {
        if (++checks === 1) await cold.promise
        return offline ? route.fulfill({ status: 503 }) : route.fulfill({ json: status })
      }
      const file = resolve(dist, pathname === '/' ? 'index.html' : '.' + pathname)
      assert(file.startsWith(dist + '/'))
      return route.fulfill({ path: file })
    })
    // Simulate an actual streamed response, including a broken UTF-8 character
    // across chunks, incomplete records, and a server which never finishes.
    await context.addInitScript(() => {
      window.posts = []
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.supportCode = text
          },
        },
      })
      const fetchLocal = window.fetch
      window.fetch = async (url, options) => {
        if (url !== '/api/ask') return fetchLocal(url, options)
        const payload = JSON.parse(options.body)
        window.posts.push(payload)
        const encoder = new TextEncoder()
        const stream = new ReadableStream({
          start(controller) {
            const send = (event) => controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
            const requestId = '00000000-0000-4000-8000-' + String(window.posts.length).padStart(12, '0')
            send({ requestId })
            send({ status: 'Checking a source' })
            if (window.testMode === 'early') {
              controller.enqueue(encoder.encode('{"never-render-this-fragment'))
              controller.close()
              return
            }
            const evidence = { sources: ['القراءة'], links: ['https://example.org/book'] }
            if (window.testMode?.startsWith('guide')) {
              const guide = {
                ...evidence,
                kind: 'Guide',
                question: payload.question,
                answer: 'A saved reading. [1]\n\nA second point. [1]',
              }
              send({ guide: { ...guide, kind: 'AI', answer: 'Do not render generated fragments' } })
              send({ guide: { ...guide, links: ['javascript:alert(1)'], answer: 'Unsafe links' } })
              send({ guide: { ...guide, question: 'unrelated', answer: 'Unrelated reading' } })
              if (window.testMode !== 'guide-invalid') send({ guide })
            }
            const record = encoder.encode(JSON.stringify({ evidence }) + '\n')
            const split = record.findIndex((x) => x > 127) + 1
            controller.enqueue(record.slice(0, split))
            controller.enqueue(record.slice(split))
            if (['stall', 'timeout', 'guide', 'guide-invalid'].includes(window.testMode)) {
              options.signal.addEventListener('abort', () =>
                controller.error(new DOMException('Stopped', 'AbortError')),
              )
              return
            }
            if (!['drop', 'guide-drop'].includes(window.testMode)) {
              const result = {
                question: payload.question,
                kind: 'AI',
                consent: payload.consent,
                answer: 'A complete reply. [1]',
                ...evidence,
              }
              if (window.testMode === 'direct') {
                result.sources = []
                result.links = []
                result.answer = 'Direct reply.'
              }
              controller.enqueue(encoder.encode(JSON.stringify({ result })))
            }
            controller.close()
          },
        })
        return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } })
      }
    })
    const page = await context.newPage()
    await page.clock.install()
    page.on('pageerror', (err) => errors.push(err.message))
    page.setDefaultTimeout(6500)
    const button = (name) => page.getByRole('button', { name, exact: true })
    const ask = page.getByLabel('Ask a question')
    const send = button('Send question')
    const posts = () => page.evaluate(() => window.posts)
    const scenario = (mode) => page.evaluate((m) => (window.testMode = m), mode)
    const chat = () => page.evaluate(() => JSON.parse(localStorage.getItem('coptic.chats'))?.[0]?.turns)
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    const question = 'Please explain this reading.'
    await ask.fill(question)
    assert(await send.isDisabled())
    cold.resolve()
    await button('CopticAgent').waitFor()
    assert(await send.isEnabled())
    assert.equal(await ask.inputValue(), question)
    assert.deepEqual(await posts(), [])
    console.log('Slow startup preserves the draft without selecting offline or sending')
    await scenario('early')
    await send.click()
    assert.equal(await page.getByRole('dialog', { name: 'Before you send' }).count(), 0)
    await page.locator('[role=alert] .requestRef').waitFor()
    assert(!(await page.locator('body').innerText()).includes('never-render-this-fragment'))
    assert.equal(await ask.inputValue(), question)
    assert(!(await chat()))
    await scenario('drop')
    await send.click()
    const first = page.locator('article').first()
    await first.locator('.requestRef').click()
    assert.equal(await page.evaluate(() => window.supportCode), requestId(2))
    assert.match(await first.locator('.sources').innerText(), /القراءة/)
    assert.equal(await ask.inputValue(), question)
    assert.equal((await chat())[0].requestId, requestId(2))
    await first.getByRole('button', { name: 'Report answer' }).click()
    await button('Incomplete').click()
    await page.getByText('Report sent. Thank you.').waitFor()
    assert.deepEqual(reports, [{ reason: 'Incomplete', requestId: requestId(2) }])
    console.log('Incomplete response reports only the request ID and category')
    console.log('Missing final response keeps retry text, request ID and available evidence')
    await scenario('stall')
    await send.click()
    await page.locator('.pendingSources a').first().waitFor()
    await button('Stop').click()
    assert.equal((await posts()).length, 3, 'Stop must not submit the restored question')
    assert.equal(await ask.inputValue(), question)
    assert.equal((await chat()).length, 1)
    await scenario('complete')
    await send.click()
    await page.locator('article').nth(1).getByText('A complete reply.', { exact: false }).waitFor()
    assert.equal((await chat())[1].requestId, requestId(4))
    await ask.fill('A follow-up question.')
    await send.click()
    await page.locator('article').nth(2).waitFor()
    assert(
      (await posts()).every(
        (p) => p.progress && p.history.length === 0 && p.consent?.endsWith('/allow-retention'),
      ),
    )
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    assert.deepEqual(errors, [])
    console.log(
      'Stop, retry, split UTF-8, final record without trailing newline and no default history transfer passed',
    )
    await scenario('timeout')
    await ask.fill('A delayed response.')
    await send.click()
    await page.locator('.pendingSources a').first().waitFor()
    await page.clock.fastForward(200000)
    await page
      .locator('article')
      .nth(3)
      .getByText(/timed out/i)
      .waitFor()
    assert.equal(await ask.inputValue(), 'A delayed response.')
    assert.equal((await posts()).length, 6)
    await scenario('direct')
    await send.click()
    const direct = page.locator('article').nth(4)
    await direct.getByText('Direct reply.').waitFor()
    assert.equal(await direct.locator('.sources a').count(), 0)
    assert.equal(await direct.locator('.requestRef').count(), 0)
    assert.equal((await chat())[4].requestId, requestId(7))
    console.log('Client deadline preserves the draft and manual retry replaces provisional sources')
    await scenario('guide-invalid')
    await ask.fill('Can you pull ECF commentary on 1 John 5:16?')
    await send.click()
    await page.locator('.pendingSources a').first().waitFor()
    assert.equal(await page.locator('.readyGuide').count(), 0)
    await button('Stop').click()
    await scenario('guide')
    await send.click()
    const reading = page.getByRole('region', { name: 'Saved commentary' })
    await reading.getByText('A saved reading. [1]').waitFor()
    await reading.getByText('Read notes and sources').click()
    await reading.getByText('A second point. [1]').waitFor()
    assert.equal(await reading.locator('.sources a').getAttribute('href'), 'https://example.org/book')
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await button('Keep this guide and stop waiting').click()
    await page.locator('article').nth(5).waitFor()
    assert.equal((await chat())[5].kind, 'Guide')
    assert.equal((await chat())[5].requestId, requestId(9))
    assert.equal(await ask.inputValue(), '')
    assert.equal((await posts()).length, 9)
    await scenario('guide-drop')
    await ask.fill('1 John 5:16 commentary')
    await send.click()
    await page.locator('article').nth(6).waitFor()
    assert.equal((await chat())[6].kind, 'Guide')
    assert.equal((await chat())[6].requestId, requestId(10))
    assert.match((await chat())[6].answer, /second point/)
    await scenario('guide-complete')
    await send.click()
    await page.locator('article').nth(7).waitFor()
    assert.equal((await chat())[7].kind, 'AI')
    assert.equal(await page.locator('.readyGuide').count(), 0)
    assert.equal((await chat()).length, 8)
    console.log(
      'A checked reading survives cancellation and interrupted streams, with no duplicate after a full answer',
    )
    offline = true
    checks = 0
    await page.reload({ waitUntil: 'domcontentloaded' })
    await button('Reconnect').waitFor()
    assert.equal(checks, 2)
    await ask.fill('On-device draft')
    offline = false
    const ready = page.waitForResponse((r) => r.url() === origin + '/api/status' && r.ok())
    await button('Reconnect').click()
    await ready
    await page.locator('button.mode').click()
    await page
      .locator('.modeOption')
      .first()
      .evaluate((b) => {
        if (b.disabled) throw Error('Still disconnected')
      })
    await button('Close').click()
    await button('CopticGPT Offline').waitFor()
    assert.equal(await ask.inputValue(), 'On-device draft')
    assert.deepEqual(await posts(), [])
    assert.equal((await chat()).length, 8)
    assert.deepEqual(errors, [])
    console.log('Bounded startup retry, manual recovery, offline draft privacy and persisted history passed')
    await button('Open menu').click()
    await button('Settings').click()
    await page.getByRole('switch', { name: 'Keep chat history on this device' }).click()
    await page.waitForFunction(() => localStorage.getItem('coptic.chats') === null)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await button('CopticAgent').waitFor()
    assert(!(await chat()))
    assert.deepEqual(errors, [])
    console.log('Opting out removes stored conversations and persists across reload')
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
