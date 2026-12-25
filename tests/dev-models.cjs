// After npm run build, use the Playwright setup in docs/ANDROID.md.
// node tests/dev-models.cjs [--webkit]. PWA_URL optionally selects an app host.
// Only same-origin assets and GET /api/status can ever go to a live host.
// Both levels of interception use a fake credential and prevent provider traffic.
const { chromium, webkit, devices } = require('playwright')
const { resolve } = require('node:path')
const assert = require('node:assert/strict')
const { paidReasoners, openRouterEndpoint } = require('../web/src/reasoners.ts')
const dist = resolve(process.env.PWA_DIST || 'dist')
const live = Boolean(process.env.PWA_URL)
const fake = 'synthetic-only-dev-credential'
const slogan = 'An AI Coptic Servant here to help you on your journey in the Coptic Orthodox Faith.'
// Only the reasoning controls from the public OpenRouter cards, normalized
// through epignosis/models.ts paidMenus. Keep tests deterministic offline.
const fixture = {
  'tencent/hy4.1-flash': { choices: ['high', 'none'], default: 'high' },
  'subquadratic/subq-savant-1.5': {
    choices: ['max', 'xhigh', 'high', 'medium', 'low', 'minimal'],
    default: 'high',
  },
  'prime-intellect/intellect-4': { choices: ['max', 'high', 'low'], default: 'max' },
  'mistralai/mistral-5-flash': { choices: ['max', 'high', 'low'], default: 'high' },
  'mistralai/mistral-5-nano': { choices: ['max', 'high', 'low'], default: 'high' },
  'deepseek/deepseek-v4.1-flash-1214': { choices: ['max', 'high', 'low', 'none'], default: 'high' },
  'meta/muse-ember-1.1': { choices: ['max', 'xhigh', 'high', 'medium', 'low', 'minimal'], default: 'max' },
  'qwen/qwen4-35b-a3b': { choices: ['xhigh', 'high', 'low', 'none'], default: 'high' },
  'upstage/solar-mini-4-5': {
    choices: ['max', 'xhigh', 'high', 'medium', 'low', 'minimal', 'none'],
    default: 'none',
  },
  'thinkingmachines/inkling-2-mini': {
    choices: ['max', 'high', 'medium', 'low', 'minimal', 'none'],
    default: 'high',
  },
  'anthropic/claude-haiku-5.5': {
    choices: ['max', 'xhigh', 'high', 'medium', 'low', 'none'],
    default: 'medium',
  },
  'openai/gpt-6-luna': { choices: ['max', 'xhigh', 'high', 'medium', 'low', 'none'], default: 'medium' },
  'ibm-granite/granite-4.2-8b': { choices: ['high', 'low', 'none'], default: 'high' },
  'z-ai/glm-5.3-flash': { choices: ['max', 'high', 'low'], default: 'max' },
  'z-ai/glm-5.3': { choices: ['max', 'high', 'low'], default: 'max' },
  'nvidia/nemotron-3.5-lightning': { choices: ['on', 'off'], toggle: true },
  'qwen/qwen3.7-flash': { choices: ['on', 'off'], toggle: true, default: 'on' },
  'google/gemma-4-26b-a4b-it': { choices: ['on', 'off'], toggle: true, default: 'off' },
  'google/gemma-4-31b-it': { choices: ['on', 'off'], toggle: true, default: 'off' },
  'nvidia/nemotron-3-super-120b-a12b': { choices: ['medium', 'low', 'none'], default: 'medium' },
  'openai/gpt-5-nano': { choices: ['high', 'medium', 'low', 'minimal'], default: 'medium' },
}
function mockStatus(stage) {
  const model = 'synthetic/test:free'
  return {
    stage,
    index: 'guides',
    model,
    models: [
      { id: model, name: 'Test', reasoning: true, menu: { choices: ['high', 'low'], default: 'low' } },
    ],
    paidMenus: stage === 'dev' ? fixture : undefined,
  }
}
async function check(browser, simulatedStage) {
  const origin = live ? new URL(process.env.PWA_URL).origin : 'https://' + simulatedStage + '.invalid'
  const context = await browser.newContext({
    ...devices['iPhone 15 Pro Max'],
    serviceWorkers: 'block',
    locale: 'en-US',
  })
  const failures = [],
    asks = [],
    qa = []
  let status
  let catalog = mockStatus(simulatedStage)
  let checks = 0
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const body = req.postData() || ''
    if ([url.href, JSON.stringify(req.headers()), body].some((s) => s.includes(fake)))
      failures.push('Credential escaped simulated provider')
    if (
      live &&
      url.hostname === 'vercel.live' &&
      req.method() === 'GET' &&
      req.resourceType() === 'script' &&
      !failures.length
    )
      return route.abort()
    if (url.origin !== origin || failures.length) {
      failures.push('Unexpected network request')
      return route.abort()
    }
    if (url.pathname === '/api/qa' && req.method() === 'POST') {
      qa.push(req.postDataJSON())
      return route.fulfill({ status: 204 })
    }
    if (url.pathname === '/api/ask' && req.method() === 'POST') {
      const payload = req.postDataJSON()
      asks.push(payload)
      const result = {
        kind: 'Search',
        question: payload.question,
        answer: '',
        sources: ['Note'],
        readings: [{ source: 'Note', text: 'An example passage.' }],
        debug: { model: 'custom', elapsed: 3, steps: [] },
      }
      return route.fulfill({ contentType: 'application/x-ndjson', body: JSON.stringify({ result }) + '\n' })
    }
    if (req.method() !== 'GET') return route.abort()
    if (url.pathname === '/api/status') {
      checks++
      status = live ? await (await route.fetch({ maxRedirects: 0 })).json() : catalog
      return route.fulfill({ json: status })
    }
    if (!/^\/(?:assets\/[^/]+|[\w.-]*)$/.test(url.pathname)) return route.abort()
    if (live) return route.continue()
    const path = resolve(dist, url.pathname === '/' ? 'index.html' : url.pathname.slice(1))
    return path.startsWith(dist + '/') ? route.fulfill({ path }) : route.abort()
  })
  await context.addInitScript(
    ({ endpoint, credential }) => {
      window.simulatedCalls = []
      const local = window.fetch
      window.fetch = async (url, options) => {
        if (url !== endpoint) return local(url, options)
        if (
          options.method !== 'POST' ||
          options.redirect !== 'error' ||
          options.credentials !== 'omit' ||
          new Headers(options.headers).get('authorization') !== 'Bearer ' + credential ||
          options.body.includes(credential)
        )
          throw Error('Incorrect provider request')
        const body = JSON.parse(options.body)
        window.simulatedCalls.push(body)
        return new Response(
          JSON.stringify({
            model: body.model,
            usage: { prompt_tokens: 400, completion_tokens: 50, cost: 0.000013, internal: credential },
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({ paragraphs: [{ text: 'Mocked review.', citations: [1] }] }),
                  reasoning: 'not-for-display',
                },
              },
            ],
          }),
          { headers: { 'Content-Type': 'application/json' } },
        )
      }
    },
    { endpoint: openRouterEndpoint, credential: fake },
  )
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(live ? 20000 : 9000)
    page.on('pageerror', (e) => failures.push(e.name))
    const button = (name) => page.getByRole('button', { name, exact: true })
    const settings = async () => {
      await button('Open menu').click()
      await button('Settings').click()
      await page.locator('dialog .offlineModel').waitFor()
    }
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    await page.locator('button.mode[aria-label="CopticAgent"]').waitFor()
    assert.equal(await page.locator('.intro').textContent(), slogan)
    const stage = status.stage
    assert(['dev', 'tester', 'production'].includes(stage))
    await settings()
    const panel = page.locator('dialog .devReasoners')
    if (stage !== 'dev') {
      assert.equal(status.paidMenus, undefined)
      assert.equal(await panel.count(), 0)
      assert.equal(await page.getByLabel('Paid model', { exact: true }).count(), 0)
      assert.equal(await page.locator('input[name=devKey]').count(), 0)
      if (!live && simulatedStage === 'tester') {
        const age = () =>
          page.evaluate(() => {
            const now = Date.now()
            Date.now = () => now + 301_000
          })
        const resume = () =>
          page.evaluate(() => {
            document.dispatchEvent(new Event('visibilitychange'))
            window.dispatchEvent(new PageTransitionEvent('pageshow'))
          })
        const id = catalog.model
        const free = page.getByLabel('AI model', { exact: true })
        const effort = page.getByLabel('Reasoning effort', { exact: true })
        const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('coptic.reasoning-levels')))
        await effort.selectOption('high')
        assert.deepEqual(await saved(), { [id]: 'high' })
        await page.reload({ waitUntil: 'domcontentloaded' })
        await button('CopticAgent').waitFor()
        await settings()
        assert.equal(await effort.inputValue(), 'high')
        await button('Close').click()
        const question = page.getByLabel('Ask a question')
        await question.fill('Synthetic draft')
        await resume()
        assert.equal(checks, 2)
        // An expired card must not quietly downgrade the saved setting.
        catalog.models[0].menu = { choices: ['low'], default: 'low' }
        await age()
        await settings()
        await button('Use the current model default').waitFor()
        assert.equal(checks, 3)
        await button('Close').click()
        assert(await button('Send question').isDisabled())
        await button('Review model settings').click()
        await button('Use the current model default').click()
        assert.deepEqual(await saved(), {})
        await button('Close').click()
        assert(await button('Send question').isEnabled())
        // A foreground refresh may replace the server's recommendation. A
        // user must select the new route before sending their existing draft.
        catalog = {
          ...catalog,
          model: 'synthetic/next:free',
          models: [{ id: 'synthetic/next:free', name: 'Next', reasoning: false }],
        }
        await age()
        await resume()
        await button('Review model settings').waitFor()
        assert.equal(checks, 4)
        assert(await button('Send question').isDisabled())
        assert.equal(await question.inputValue(), 'Synthetic draft')
        await button('Review model settings').click()
        assert.equal(await free.inputValue(), '')
        await free.selectOption(catalog.model)
        await button('Close').click()
        assert(await button('Send question').isEnabled())
        assert.equal(asks.length, 0)
        await button('CopticAgent').click()
        await page.locator('dialog .modeOption').filter({ hasText: 'CopticGPT Offline' }).click()
        await age()
        await resume()
        await settings()
        await button('Close').click()
        assert.equal(checks, 4)
        assert.equal(asks.length, 0)
        await button('CopticGPT Offline').click()
        const updated = page.waitForResponse((response) => response.url() === origin + '/api/status')
        await page.locator('dialog .modeOption').filter({ hasText: 'CopticAgent' }).click()
        await updated
        await button('CopticAgent').waitFor()
        assert.equal(checks, 5)
        assert.equal(asks.length, 0)
        console.log('Effort persistence, stale cards, route review and offline privacy passed')
      }
      assert.deepEqual(failures, [])
      console.log(stage, 'slogan and hidden paid controls passed')
      return
    }
    const menus = status.paidMenus
    const paid = panel.getByLabel('Paid model', { exact: true })
    const reasoning = panel.locator('select').nth(1)
    const openPanel = async () => {
      if (!(await paid.isVisible())) await panel.locator('summary').first().click()
    }
    await openPanel()
    const ids = await paid.locator('option').evaluateAll((opts) => opts.map((o) => o.value))
    assert.equal(ids.length, 21)
    assert.deepEqual(ids.sort(), Object.keys(menus).sort())
    assert.deepEqual(ids, paidReasoners.map((m) => m.id).sort())
    for (const preset of paidReasoners) {
      await paid.selectOption(preset.id)
      const menu = menus[preset.id]
      assert.equal(await reasoning.getAttribute('aria-label'), menu.toggle ? 'Reasoning' : 'Reasoning effort')
      const options = await reasoning.locator('option').evaluateAll((opts) => opts.map((o) => o.value))
      assert.deepEqual(options, menu.default ? menu.choices : ['', ...menu.choices], preset.name)
      assert.equal(await reasoning.inputValue(), menu.default ?? '', preset.name)
      assert.equal(await panel.locator('a').getAttribute('href'), 'https://openrouter.ai/' + preset.id)
      assert(
        await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        preset.name + ' causes horizontal overflow',
      )
    }
    console.log('Dev slogan, all 21 reasoning menus, defaults, pricing links and mobile layout passed')
    const flash = paidReasoners[0]
    await paid.selectOption(flash.id)
    await panel.locator('.costPreview summary').click()
    const estimate = panel.locator('.costPreview output')
    assert.match(await estimate.innerText(), /\$16\.88 \/ month/)
    await panel.getByLabel('Daily users').fill('4000')
    assert.match(await estimate.innerText(), /Over \$50/)
    await panel.getByLabel('Daily users').fill('0')
    assert.match(await estimate.innerText(), /positive whole numbers/i)
    await panel.getByLabel('Daily users').fill('1000')
    assert.equal(await page.evaluate(() => window.simulatedCalls.length), 0)
    const query = async (preset, choice) => {
      const previous = asks.length
      await button('Close').click()
      await page.getByLabel('Ask a question').fill('Synthetic QA review ' + (asks.length + 1))
      await button('Send question').click()
      await page.locator('article').nth(previous).getByText('Mocked review.', { exact: false }).waitFor()
      const calls = await page.evaluate(() => window.simulatedCalls)
      assert.equal(calls.length, asks.length)
      const body = calls.at(-1)
      assert.equal(body.model, preset.id)
      assert.deepEqual(body.provider.only, preset.providers)
      assert.deepEqual(body.provider.max_price, {
        prompt: preset.prompt,
        completion: preset.completion,
        request: 0,
      })
      assert(!('max_tokens' in body || 'max_completion_tokens' in body))
      assert.deepEqual(
        body.reasoning,
        menus[preset.id].toggle
          ? { enabled: choice === 'on', exclude: true }
          : { effort: choice, exclude: true },
      )
      assert.equal(asks.at(-1).model, 'custom')
      assert.deepEqual(asks.at(-1).history, [])
      assert.equal(asks.at(-1).reasoning, undefined)
      await settings()
    }
    const initial = menus[flash.id].choices[0]
    await reasoning.selectOption(initial)
    await panel.locator('[name=devKey]').fill(fake)
    await button('Use paid model for this session').click()
    await button('Return to free models').waitFor()
    assert.equal(await panel.locator('[name=devKey]').count(), 0)
    await query(flash, initial)
    const toggle = paidReasoners.find((m) => menus[m.id].toggle)
    await paid.selectOption(toggle.id)
    await reasoning.selectOption('off')
    await button('Switch paid model').click()
    await query(toggle, 'off')
    await paid.selectOption(flash.id)
    assert.equal(await reasoning.inputValue(), initial)
    await button('Switch paid model').click()
    await query(flash, initial)
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
    await page.evaluate(async () => {
      await fetch('/api/status')
    })
    assert.equal(asks.length, 3)
    assert(qa.length > 0)
    const persisted = JSON.stringify([
      await context.storageState({ indexedDB: true }),
      await page.evaluate(() => ({ ...sessionStorage })),
      asks,
      qa,
      await page.locator('body').innerText(),
    ])
    assert(!persisted.includes(fake))
    assert(!persisted.includes('not-for-display'))
    assert(!JSON.stringify(qa).includes('Synthetic QA review'))
    assert.deepEqual(failures, [])
    await button('Return to free models').click()
    await page.getByLabel('AI model', { exact: true }).waitFor()
    await openPanel()
    assert.equal(await panel.locator('[name=devKey]').inputValue(), '')
    if (!live) {
      const levels = await page.evaluate(() => JSON.parse(localStorage.getItem('coptic.reasoning-levels')))
      assert.deepEqual(levels, { [flash.id]: initial, [toggle.id]: 'off' })
      await page.reload({ waitUntil: 'domcontentloaded' })
      await button('CopticAgent').waitFor()
      await settings()
      await openPanel()
      assert.equal(await panel.locator('[name=devKey]').inputValue(), '')
      assert.equal(await reasoning.inputValue(), initial)
      await paid.selectOption(toggle.id)
      assert.equal(await reasoning.inputValue(), 'off')
    }
    console.log(
      'Calculator, paid-session switching, routing, local data and telemetry privacy checks passed without paid traffic',
    )
  } finally {
    await context.close()
  }
}
async function main() {
  const wk = process.argv.includes('--webkit')
  const browser = await (wk ? webkit : chromium).launch(
    wk && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {},
  )
  try {
    for (const stage of live ? ['live'] : ['tester', 'production', 'dev']) await check(browser, stage)
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
