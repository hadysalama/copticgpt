// With Playwright installed, run node tests/companion-qa.cjs. All API responses are local fixtures.
const { chromium, webkit, devices } = require('playwright')
const assert = require('node:assert/strict')
const JSZip = require('jszip')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')
const { tmpdir } = require('node:os')

const title = 'How to use CopticGPT inside ChatGPT & Claude'

async function check(browser, origin, width, height) {
  const mobile = width <= 900
  const name = browser.browserType().name()
  const page = await browser.newPage({
    ...(mobile ? devices['iPhone 15 Pro Max'] : {}),
    viewport: { width, height },
    deviceScaleFactor: 1,
    serviceWorkers: 'block',
  })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(7500)
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/api/status') {
      return route.fulfill({
        json: { model: 'test', index: 'guides', models: [{ id: 'test', name: 'Test' }] },
      })
    }
    if (url.pathname === '/api/qa') return route.fulfill({ status: 204 })
    if (url.pathname.startsWith('/api/')) return route.abort()
    return route.continue()
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text
        },
      },
    })
  })
  const screenshot = async (part) => {
    if (process.env.QA_SCREENSHOTS) {
      await page.screenshot({
        path: resolve(process.env.QA_SCREENSHOTS, name + '-' + width + '-' + part + '.png'),
      })
    }
  }
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const menu = async () => {
    if (mobile) await button('Open menu').click()
  }
  const dialog = page.getByRole('dialog', { name: title })
  const fits = async (locator) => {
    assert(
      await locator.evaluate((node) => {
        const bounds = node.getBoundingClientRect()
        return (
          node.scrollWidth <= node.clientWidth + 1 &&
          bounds.left >= -1 &&
          bounds.right <= window.innerWidth + 1
        )
      }),
      'Content overflows at ' + width,
    )
  }
  try {
    await page.goto(origin)
    await page.locator('button.mode').first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    await menu()
    await button(title).scrollIntoViewIfNeeded()
    await screenshot('sidebar')
    await fits(button(title))
    await button(title).click()
    await dialog.waitFor()
    await fits(dialog)
    const close = dialog.getByRole('button', { name: 'Close' })
    const heading = await dialog.getByRole('heading', { name: title }).boundingBox()
    assert(heading.x + heading.width <= (await close.boundingBox()).x + 1)
    await screenshot('chatgpt')
    assert.equal(await button('ChatGPT').getAttribute('aria-pressed'), 'true')
    assert.equal(
      await dialog.getByRole('link', { name: 'ChatGPT plugins' }).getAttribute('href'),
      'https://chatgpt.com/plugins',
    )
    await button('Copy CopticGPT example').click()
    assert.match(await page.evaluate(() => window.copied), /1 John 5:16/)
    await button('Copy CopticAgent example').click()
    assert.match(await page.evaluate(() => window.copied), /Good Samaritan/)
    await dialog.getByText('Can’t find the plugin?').click()
    for (const skill of ['CopticGPT', 'CopticAgent']) {
      await button('Copy ' + skill + ' instructions').click()
      assert((await page.evaluate(() => window.copied)).startsWith('# ' + skill))
    }
    await button('Claude').click()
    await dialog.evaluate((node) => (node.scrollTop = 0))
    await screenshot('claude')
    assert.equal(
      await dialog.getByRole('link', { name: 'Claude plugins' }).getAttribute('href'),
      'https://claude.ai/plugins',
    )
    for (const [skill, id] of [
      ['CopticGPT', 'copticgpt'],
      ['CopticAgent', 'coptic-agent'],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        button('Download ' + skill + ' ZIP').click(),
      ])
      assert.equal(file.suggestedFilename(), id + '.zip')
      const zip = await JSZip.loadAsync(readFileSync(await file.path()))
      assert.equal((await zip.file(id + '/SKILL.md').async('string')).split('\n')[1], 'name: ' + id)
    }
    await dialog.getByText('Using Claude Code?').click()
    await button('Copy Install commands').click()
    assert.match(
      await page.evaluate(() => window.copied),
      /claude plugin install copticgpt@copticgpt-marketplace/,
    )
    await fits(dialog)
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw Error('Test denies clipboard')
      }
    })
    await button('Copy CopticAgent example').click()
    assert.match(await page.evaluate(() => window.getSelection().toString()), /Good Samaritan/)
    await close.click()
    await menu()
    await button('Settings').click()
    const link = page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: title })
    await link.scrollIntoViewIfNeeded()
    await fits(link)
    await screenshot('settings')
    await link.click()
    await dialog.waitFor()
    await fits(dialog)
    await screenshot('reopen')
    assert.equal(
      await dialog.evaluate((node) => node.scrollTop),
      0,
      'Guide opens scrolled down from Settings',
    )
    await close.click()
    assert.deepEqual(errors, [])
    console.log(name + ' ' + width + 'px passed sidebar, Settings, copy and ZIPs')
  } finally {
    await page.close()
  }
}

async function main() {
  const { createServer } = await import('vite')
  const server = await createServer({
    root: 'web',
    configFile: false,
    envDir: false,
    cacheDir: resolve(tmpdir(), 'coptic-companion-' + process.pid),
    server: { host: '127.0.0.1', port: 0, hmr: false, fs: { allow: ['web', 'node_modules'] } },
  })
  try {
    await server.listen()
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port
    for (const engine of [chromium, webkit]) {
      const browser = await engine.launch(
        engine === webkit && process.env.WEBKIT_EXECUTABLE
          ? { executablePath: process.env.WEBKIT_EXECUTABLE }
          : {},
      )
      try {
        for (const [width, height] of [
          [320, 640],
          [430, 932],
          [1280, 800],
        ]) {
          await check(browser, origin, width, height)
        }
      } finally {
        await browser.close()
      }
    }
  } finally {
    await server.close()
  }
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
