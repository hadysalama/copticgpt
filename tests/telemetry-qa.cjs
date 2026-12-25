// Run after npm run build with optional Playwright as described in docs/ANDROID.md.
// All page requests are intercepted. The only data used here are synthetic fixtures.
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const { resolve } = require('node:path')
const { qaBatch } = require('../epignosis/qa.ts')
const { actions, durations, volumes, modes, faults } = require('../web/src/qa-schema.ts')
const vocabulary = new Map(
  Object.entries({ type: actions, duration: durations, volume: volumes, mode: modes, fault: faults }),
)
const dist = resolve(process.env.PWA_DIST || 'dist')
const origin = 'https://coptic-qa.invalid'
const text = 'EyXInput-δοκιμή-اختبار'
const secret = 'EyXSecretOnly'
const model = 'synthetic/model:free'
const status = { index: 'pinecone', model, models: [{ id: model, name: 'Test model', reasoning: false }] }
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

function validate(packet) {
  assert(qaBatch.safeParse(packet).success, 'Captured payload rejected by Epignosis')
  assert.deepEqual(Object.keys(packet).sort(), ['events', 'platform', 'session'])
  assert.match(packet.session, uuid)
  assert.equal(packet.platform, 'ios')
  assert(Array.isArray(packet.events) && packet.events.length && packet.events.length <= 32)
  for (const event of packet.events) {
    assert.equal(typeof event.type, 'string')
    for (const [field, value] of Object.entries(event)) {
      assert(vocabulary.get(field)?.includes(value), 'Unexpected QA metadata for field ' + field)
    }
  }
}

async function main() {
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ ...devices['iPhone 15 Pro Max'], serviceWorkers: 'block' })
    await context.addCookies([{ name: 'testSession', value: 'EyXCookie', url: origin }])
    const errors = []
    const packets = []
    let questions = 0
    let failTelemetry = false
    await context.route('**/*', async (route) => {
      const req = route.request()
      const { origin: target, pathname } = new URL(req.url())
      if (target === origin && pathname === '/api/qa' && req.method() === 'POST') {
        const headers = await req.allHeaders()
        if (
          req.url() !== origin + '/api/qa' ||
          headers.cookie ||
          headers.authorization ||
          headers.referer ||
          /EyX/i.test(JSON.stringify(headers))
        )
          errors.push('QA request retained credentials or page URL')
        if (/EyX|δοκιμή|اختبار|https?:|\.invalid|@|<|>/.test(req.postData() || ''))
          errors.push('Text or URL included in telemetry')
        packets.push(req.postDataJSON())
        return route.fulfill({ status: failTelemetry ? 503 : 204 })
      }
      if (target === origin && pathname === '/api/ask' && req.method() === 'POST') {
        questions++
        const { question, consent } = req.postDataJSON()
        const result = {
          question,
          consent,
          kind: 'AI',
          answer: 'EyXAnswer [1]',
          sources: ['EyXSource'],
          links: ['https://example.invalid/EyXLink'],
        }
        return route.fulfill({ contentType: 'application/x-ndjson', body: JSON.stringify({ result }) + '\n' })
      }
      if (target !== origin || req.method() !== 'GET') {
        errors.push('Unexpected request ' + pathname)
        return route.abort()
      }
      if (pathname === '/api/status') return route.fulfill({ json: status })
      const file = resolve(dist, pathname === '/' ? 'index.html' : '.' + pathname)
      assert(file.startsWith(dist + '/'))
      return route.fulfill({ path: file })
    })
    const page = await context.newPage()
    await page.clock.install()
    page.on('pageerror', (err) => errors.push(err.message))
    page.setDefaultTimeout(6000)
    const button = (name) => page.getByRole('button', { name, exact: true })
    const ask = page.getByLabel('Ask a question')
    const settings = async () => {
      await button('Open menu').click()
      await button('Settings').click()
    }
    const flush = async () => {
      await page.clock.fastForward(6500)
      // Let any timer-triggered network requests reach the mock handler.
      await page.evaluate(async () => {
        await fetch('/api/status')
      })
    }
    const simulateCrash = () =>
      page.evaluate(() => {
        const error = new TypeError('EyXError: simulated private details')
        window.dispatchEvent(
          new ErrorEvent('error', {
            message: error.message,
            error,
            filename: 'https://example.invalid/EyXFile.js',
            lineno: 567,
          }),
        )
      })
    const hide = () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await page.goto(origin + '/?private=EyXURL#EyXHash', { waitUntil: 'domcontentloaded' })
    await button('CopticAgent').waitFor()
    const privacy = page.getByRole('button', { name: /privacy & diagnostics/i })
    assert(await privacy.isVisible())
    assert.match(await privacy.innerText(), /providers may (save|retain)/i)
    await settings()
    await button('About & privacy').click()
    const disclosure = await page.locator('dialog').innerText()
    assert.match(disclosure, /automatically records/i)
    assert.match(disclosure, /editing activity/i)
    assert.match(disclosure, /seven days/i)
    assert.match(disclosure, /individual keys/i)
    await button('Close').click()
    await settings()
    await flush()
    const start = packets.length
    await page.locator('.provider summary').click()
    await flush()
    const beforeSecret = packets.length
    await page.getByLabel('Model ID', { exact: true }).fill('EyXModel')
    await page.getByLabel('API key', { exact: true }).pressSequentially(secret)
    await flush()
    assert.equal(packets.length, beforeSecret, 'Provider typing must not produce telemetry')
    await button('Close').click()
    await ask.fill(text)
    await ask.pressSequentially('EyXTyped')
    await flush()
    assert(
      !packets
        .slice(start)
        .flatMap((p) => p.events)
        .some((e) => e.volume),
      'Only a completed submit should send an input size',
    )
    await button('Web').click()
    await button('Send question').click()
    await page.locator('article .prose').waitFor()
    assert(await privacy.isVisible())
    assert.match(await privacy.innerText(), /providers may (save|retain)/i)
    assert.equal(questions, 1, 'One click should submit exactly one question')
    await button('Save answer').click()
    await page.evaluate(() => {
      const element = document.createElement('button')
      element.textContent = 'EyXDOM'
      element.setAttribute('aria-label', 'EyXLabel')
      element.className = 'EyXClass'
      document.body.append(element)
      element.click()
      element.remove()
    })
    await flush()
    const usage = packets.slice(start).flatMap((p) => p.events)
    assert(
      usage.some((e) => e.volume),
      'Missing coarse input size on submit',
    )
    assert.equal(usage.filter((e) => e.volume).length, 1, 'Only the submitted message should report its size')
    for (const action of ['web_on', 'submit', 'draft', 'answer', 'bookmark'])
      assert(
        usage.some((e) => e.type === action),
        'Missing UI event ' + action,
      )
    assert.equal(usage.find((e) => e.type === 'draft').volume, '6_20')
    console.log('UI actions', [...new Set(usage.map((e) => e.type))])
    // Leave the five-second minimum interval between batches.
    await page.clock.fastForward(5100)
    const beforeCrash = packets.length
    await simulateCrash()
    await page.clock.fastForward(500)
    await page.evaluate(async () => {
      await fetch('/api/status')
    })
    assert(
      packets
        .slice(beforeCrash)
        .some((p) => p.events.some((e) => e.type === 'error' && e.fault === 'TypeError')),
      'Missing error classification',
    )
    assert.deepEqual(errors, [])
    packets.forEach(validate)
    const valid = packets[0]
    for (const invalid of [
      { text: 'private' },
      { session: 'personal' },
      { platform: 'custom user agent' },
      { events: [] },
      { events: Array(33).fill({ type: 'menu' }) },
      { events: [{ type: 'draft', key: 'A' }] },
      { events: [{ type: 'draft', volume: 57 }] },
      { events: [{ type: 'answer', duration: 1234 }] },
      { events: [{ type: 'error', fault: 'private message' }] },
      { events: [{ type: 'web_on', url: 'private link' }] },
      { events: [{ type: 'keystroke' }] },
    ])
      assert(!qaBatch.safeParse({ ...valid, ...invalid }).success, 'Server accepted unsupported QA data')
    assert.equal(new Set(packets.map((p) => p.session)).size, 1)
    console.log('Events contain only safe metadata, without raw keys, inputs, messages, URLs or errors')
    failTelemetry = true
    await button('Web').click()
    await flush()
    await ask.fill('EyXAnother synthetic question')
    await button('Send question').click()
    await page.locator('article').nth(1).waitFor()
    assert.equal(questions, 2, 'QA endpoint errors must not interfere with answers')
    await flush()
    failTelemetry = false
    await button('Save answer').last().click()
    const beforeHide = packets.length
    await hide()
    await page.evaluate(async () => {
      await fetch('/api/status')
    })
    assert(packets.length > beforeHide, 'pagehide should flush pending events')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await button('CopticAgent').waitFor()
    await flush()
    await button('Web').click()
    await flush()
    assert.notEqual(packets.at(-1).session, packets[0].session, 'Session must be ephemeral')
    await page.locator('button.mode').click()
    await page.locator('.modeOption').nth(3).click()
    await button('CopticGPT Offline').waitFor()
    const beforeLocal = packets.length
    await ask.fill('EyXLocal')
    await simulateCrash()
    await hide()
    await flush()
    assert.equal(packets.length, beforeLocal, 'Offline mode must not send QA events')
    assert.deepEqual(errors, [])
    packets.forEach(validate)
    console.log(
      'QA endpoint failures leave chat usable. Pending events flush on pagehide. A fresh session starts on reload.',
    )
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
