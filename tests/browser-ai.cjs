// PWA_DIST=/path/to/web/dist node tests/browser-ai.cjs [--chromium | --webkit]
// Run against a regular web build. Only the Prompt API and status service
// are simulated. No installed browser model, account, or download is needed.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { resolve } = require('node:path')
const express = require('express')
const { chromium, webkit, devices } = require('playwright')

function mockPromptAPI() {
  // Only the model's availability persists across reloads. The application
  // must restore (or discard) its own model preference.
  const api = (window.testAI = {
    state: sessionStorage.getItem('testAI.state') || 'unavailable',
    events: [],
    set(state) {
      this.state = state
      sessionStorage.setItem('testAI.state', state)
    },
  })
  Object.defineProperty(window, 'LanguageModel', {
    configurable: true,
    value:
      api.state === 'absent'
        ? undefined
        : {
            async availability() {
              return api.state
            },
            async create({ signal, monitor, initialPrompts }) {
              const type = monitor ? 'setup' : 'answer'
              api.events.push(type)
              signal.addEventListener('abort', () => api.events.push('abort ' + type), { once: true })
              if (monitor) {
                const progress = new EventTarget()
                monitor(progress)
                const event = new Event('downloadprogress')
                Object.defineProperty(event, 'loaded', { value: 0.42 })
                progress.dispatchEvent(event)
                // A browser can complete setup concurrently with an abort. The
                // resulting session must still be released and never selected.
                await new Promise((resolve) => {
                  api.finishSetup = () => {
                    if (!signal.aborted) api.set('available')
                    resolve()
                  }
                })
              }
              return {
                async prompt(input, options) {
                  if (
                    options.signal !== signal ||
                    initialPrompts?.[0]?.role !== 'system' ||
                    !initialPrompts[0].content
                  )
                    throw Error('Missing system prompt or signal')
                  api.events.push('prompt')
                  if (input.includes('probeAI-cancel')) {
                    await new Promise((resolve) => {
                      api.finishAnswer = resolve
                    })
                    return 'probeAI-late'
                  }
                  if (!input.includes('probeAI-success')) throw Error('Missing test input')
                  return '<think>probeAI-hidden</think>\nprobeAI-visible'
                },
                destroy() {
                  api.events.push('destroy ' + type)
                },
              }
            },
          },
  })
}

const button = (root, name) => root.getByRole('button', { name, exact: true })
async function run(page, origin) {
  const panel = page.locator('.offlineSetup .offlineModel')
  const picker = panel.getByLabel('On-device model')
  const setState = (state) => page.evaluate((value) => window.testAI.set(value), state)
  const preference = () => page.evaluate(() => localStorage.getItem('coptic.offlineEngine'))
  const checkEvents = async (...events) => {
    assert.deepEqual(await page.evaluate(() => window.testAI.events), events)
  }
  const send = async (text) => {
    await page.getByLabel('Ask a question').fill(text)
    await button(page, 'Send question').click()
  }

  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await button(page, 'CopticGPT Offline').waitFor()
  assert(await page.evaluate(() => isSecureContext))
  assert.equal(await preference(), null)
  await picker.selectOption('device-system')
  await panel.getByText(/This model is unavailable/).waitFor()
  await setState('downloading')
  await button(panel, 'Check again').click()
  await panel.getByText(/Your device is preparing/).waitFor()
  await setState('downloadable')
  await button(panel, 'Check again').click()
  await button(panel, 'Download Browser AI').waitFor()
  await checkEvents()

  await button(panel, 'Download Browser AI').click()
  await panel.getByText('42%', { exact: true }).waitFor()
  await button(panel, 'Stop setup').click()
  await checkEvents('setup', 'abort setup')
  await page.evaluate(() => window.testAI.finishSetup())
  await panel.getByText('Setup canceled.').waitFor()
  assert.equal(await preference(), null)
  const canceled = ['setup', 'abort setup', 'destroy setup']
  await checkEvents(...canceled)

  await button(panel, 'Download Browser AI').click()
  await panel.getByText('42%', { exact: true }).waitFor()
  await page.evaluate(() => window.testAI.finishSetup())
  await panel.waitFor({ state: 'hidden' })
  assert.equal(await preference(), 'system')
  await checkEvents(...canceled, 'setup', 'destroy setup')

  await page.reload()
  await page.waitForFunction(
    () => !document.querySelector('.offlineSetup') && document.querySelector('textarea'),
  )
  assert.equal(await preference(), 'system')
  await checkEvents()
  await send('probeAI-success')
  const answer = page.locator('article .prose')
  assert.equal((await answer.innerText()).trim(), 'probeAI-visible')
  assert.equal((await page.locator('article h3 small').innerText()).trim(), 'Offline')
  const success = ['answer', 'prompt', 'destroy answer']
  await checkEvents(...success)

  await send('probeAI-cancel')
  await page.waitForFunction(() => !!window.testAI.finishAnswer)
  await button(page, 'Stop').click()
  await checkEvents(...success, 'answer', 'prompt', 'abort answer')
  await page.evaluate(() => window.testAI.finishAnswer())
  await page.waitForFunction(() => window.testAI.events.at(-1) === 'destroy answer')
  const answered = [...success, 'answer', 'prompt', 'abort answer', 'destroy answer']
  await checkEvents(...answered)

  // Revoke availability while the model is selected. Neither the attempted
  // question nor restoring the previous preference may trigger a download.
  await setState('downloadable')
  await send('probeAI-revoked')
  await page.getByText(/Browser AI could not answer/).waitFor()
  assert.equal(await answer.count(), 1)
  assert.doesNotMatch(await page.locator('body').innerText(), /probeAI-(hidden|late)/)
  await checkEvents(...answered)
  await page.reload()
  await picker.selectOption('device-system')
  await button(panel, 'Download Browser AI').waitFor()
  await checkEvents()

  await page.reload()
  await picker.waitFor()
  await setState('ready')
  await picker.selectOption('device-system')
  await button(panel, 'Use Browser AI').click()
  await panel.waitFor({ state: 'hidden' })
  await button(page, 'Open menu').click()
  await button(page, 'Settings').click()
  const settings = page.locator('dialog[open] .offlineModel')
  await settings.getByText('Using Browser AI', { exact: true }).waitFor()
  await button(settings, 'Stop using Browser AI').click()
  await settings.getByText('Built-in model switched off.').waitFor()
  assert.equal(await preference(), null)
  await checkEvents()
  await page.reload()
  await picker.waitFor()
  assert.notEqual(await picker.inputValue(), 'device-system')
  await checkEvents()

  await setState('absent')
  await page.reload()
  await picker.waitFor()
  assert.equal(await picker.locator('option[value="device-system"]').count(), 0)
}

async function test(engine, origin) {
  const ios = engine === webkit
  const failures = []
  const profile = mkdtempSync(resolve(tmpdir(), 'coptic-browser-ai-'))
  let browser
  try {
    browser = await engine.launch({
      ...(ios && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {}),
      env: {
        PATH: process.env.PATH,
        LANG: 'C.UTF-8',
        HOME: profile,
        TMPDIR: profile,
        XDG_CACHE_HOME: resolve(profile, 'cache'),
        XDG_DATA_HOME: resolve(profile, 'data'),
        XDG_CONFIG_HOME: resolve(profile, 'config'),
      },
    })
    const context = await browser.newContext({
      ...devices[ios ? 'iPhone 15 Pro Max' : 'Pixel 7'],
      locale: 'en-US',
      serviceWorkers: 'block',
    })
    await context.route('**/*', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (/probeAI/i.test(url.href + request.postData())) failures.push('Prompt or response on network')
      if (url.origin === origin && request.method() === 'GET') {
        if (url.pathname === '/api/status') return route.fulfill({ json: { index: 'guides', model: null } })
        if (!url.pathname.startsWith('/api/') && !/\.(gguf|litertlm|wasm)$/.test(url.pathname))
          return route.continue()
      }
      failures.push('Unexpected network request')
      return route.abort()
    })
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', (e) => failures.push(e.name))
    await page.addInitScript(mockPromptAPI)
    await run(page, origin)
    await context.close()
    assert.deepEqual(failures, [])
    console.log(
      engine.name(),
      'Browser AI setup, local answers, cancellation, revocation and switch-off passed',
    )
  } finally {
    await browser?.close()
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}

async function main() {
  const app = express()
  app.use(express.static(resolve(process.env.PWA_DIST || 'dist')))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const origin = 'http://127.0.0.1:' + server.address().port
    const engines = [chromium, webkit].filter(
      (engine) => process.argv.length === 2 || process.argv.includes('--' + engine.name()),
    )
    assert(engines.length, 'Use --chromium or --webkit, or omit for both')
    for (const engine of engines) await test(engine, origin)
  } finally {
    server.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
