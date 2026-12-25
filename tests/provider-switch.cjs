// Run after npm run build, using the optional Playwright setup in docs/ANDROID.md.
// PWA_DIST may point at another local build. All requests are intercepted.
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const { resolve, sep } = require('node:path')

const dist = resolve(process.env.PWA_DIST || 'dist')
const origin = 'https://provider-switch.invalid'
const model = 'synthetic/model:free'
const fake = 'synthetic-only-disconnected-credential'

async function main() {
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({ ...devices['iPhone 15 Pro Max'], serviceWorkers: 'block' })
    const posts = []
    const errors = []
    await context.route('**/*', (route) => {
      const req = route.request()
      const url = new URL(req.url())
      const body = req.postData() ?? ''
      if (
        url.origin !== origin ||
        [req.url(), body, ...Object.values(req.headers())].some((s) => s.includes(fake))
      ) {
        errors.push('Unexpected external request or credential transfer')
        return route.abort()
      }
      if (req.method() === 'POST' && url.pathname === '/api/qa') return route.fulfill({ status: 204 })
      if (req.method() === 'POST' && url.pathname === '/api/ask') {
        const payload = req.postDataJSON()
        posts.push(payload)
        return route.fulfill({
          json: {
            kind: 'AI',
            question: payload.question,
            answer: 'Simulated reply.',
            sources: [],
            model,
            consent: payload.consent,
          },
        })
      }
      if (req.method() !== 'GET') {
        errors.push('Unexpected request method')
        return route.abort()
      }
      if (url.pathname === '/api/status') {
        return route.fulfill({
          json: { index: 'pinecone', model, models: [{ id: model, name: 'Free test model' }] },
        })
      }
      const file = resolve(dist, url.pathname === '/' ? 'index.html' : '.' + url.pathname)
      assert(file.startsWith(dist + sep))
      return route.fulfill({ path: file })
    })

    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(7000)
    const button = (name) => page.getByRole('button', { name, exact: true })
    const settings = async () => {
      await button('Open menu').click()
      await button('Settings').click()
    }
    const restricted = page.getByRole('checkbox', { name: /request no storage/i })
    const includeHistory = page.getByRole('checkbox', { name: /include the last two exchanges/i })
    const web = button('Web')
    const send = async (question, index) => {
      await page.getByLabel('Ask a question').fill(question)
      await button('Send question').click()
      await page.locator('article').nth(index).getByText('Simulated reply.').waitFor()
    }
    await page.goto(origin)
    await button('CopticAgent').waitFor()
    await settings()
    await restricted.check()
    await button('Close').click()
    // This turn has the same model and consent as the final request. Its absence
    // from history must come from the opt-in reset, not mismatched consent.
    await send('Explain the first hour.', 0)
    assert.equal(posts[0].consent, model + '/pinecone/agent/zdr')
    await settings()
    await includeHistory.check()
    await page.locator('.provider summary').click()
    await page.locator('.provider select').first().selectOption({ label: 'Custom endpoint' })
    await page.getByLabel('HTTPS endpoint').fill('https://model.invalid/chat/completions')
    await page.getByLabel('Model ID', { exact: true }).fill('synthetic/custom')
    await page.getByLabel('API key', { exact: true }).fill(fake)
    await button('Use for this session').click()
    await button('Disconnect and forget key').waitFor()
    await button('Close').click()
    await web.click()
    assert.equal(await web.getAttribute('aria-pressed'), 'true')
    await settings()
    // Enabling Web also clears history, so opt in again before disconnecting.
    await includeHistory.check()
    await button('Disconnect and forget key').click()
    assert(await restricted.isChecked())
    await button('Close').click()

    const visibleState = { disabled: await web.isDisabled(), pressed: await web.getAttribute('aria-pressed') }
    await send('What is the Agpeya?', 1)
    assert.deepEqual(errors, [])
    assert.equal(posts.length, 2)
    const { model: selected, consent, web: requested, history } = posts[1]
    assert.deepEqual(
      { ...visibleState, selected, consent, requested, history },
      {
        disabled: true,
        pressed: 'false',
        selected: model,
        consent: model + '/pinecone/agent/zdr',
        requested: false,
        history: [],
      },
    )
    console.log('Disconnecting BYOK restores restricted routing, disables Web and keeps prior history local.')
  } finally {
    await browser.close()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
