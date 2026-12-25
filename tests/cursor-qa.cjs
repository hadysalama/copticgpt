// Build first. Run with Playwright available. Browser screenshots hide the caret
// by default, so opt into the native caret and check the pixels it painted.
const { chromium, webkit, devices } = require('playwright')
const { resolve } = require('node:path')
const assert = require('node:assert/strict')
const sharp = require('sharp')
const root = resolve(process.env.PWA_DIST || 'dist')
const origin = process.env.PWA_URL || 'https://coptic-qa.invalid'
const live = Boolean(process.env.PWA_URL)

async function painted(field, rgb) {
  for (let n = 0; n < 4; n++) {
    const image = await field.screenshot({ caret: 'initial', timeout: 5000 })
    const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const columns = Array(info.width).fill(0)
    for (let i = 0; i < data.length; i += 3) {
      if (rgb.every((value, channel) => Math.abs(data[i + channel] - value) < 8))
        columns[(i / 3) % info.width]++
    }
    if (Math.max(...columns) >= 10) return
    await field.page().waitForTimeout(200)
  }
  assert.fail('The focused field did not paint its high contrast caret')
}
async function test(engine) {
  const isWK = engine === webkit
  const browser = await engine.launch(
    isWK && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {},
  )
  try {
    const page = await browser.newPage({ ...devices['iPhone 15 Pro Max'], serviceWorkers: 'block' })
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.name))
    await page.route('**/*', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin !== new URL(origin).origin) return route.abort()
      if (url.pathname === '/api/ask')
        return route.fulfill({
          json: { kind: 'AI', model: 'test', answer: 'Peace.', question: 'Sample', sources: [] },
        })
      if (url.pathname === '/api/qa') return route.fulfill({ status: 204 })
      if (live) return route.continue()
      if (url.pathname === '/api/status')
        return route.fulfill({
          json: { model: 'test', index: 'guides', models: [{ id: 'test', name: 'Test' }] },
        })
      const file = resolve(root, url.pathname === '/' ? 'index.html' : url.pathname.slice(1))
      return file.startsWith(root + '/') ? route.fulfill({ path: file }) : route.abort()
    })
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    await page.locator('button.mode[aria-label="CopticAgent"]').waitFor()
    await page.evaluate(() => document.fonts.ready)
    const field = page.getByLabel('Ask a question')
    const focused = () => field.evaluate((el) => document.activeElement === el)
    const button = (name) => page.getByRole('button', { name, exact: true })
    for (const dark of [false, true]) {
      if (dark) await button('Dark mode').tap()
      const rgb = dark ? [255, 208, 91] : [0, 85, 190]
      for (const context of ['welcome', 'dock']) {
        await page.locator('.' + context + ' .composer').tap({ position: { x: 10, y: 9 } })
        assert(await focused(), context + ' padding tap did not focus the field')
        assert.equal(await field.evaluate((el) => getComputedStyle(el).cursor), 'text')
        assert((await field.boundingBox()).height >= 44)
        await painted(field, rgb)
        for (const value of ['Hello', 'مرحبا']) {
          await field.fill(value)
          await painted(field, rgb)
          assert.equal(await field.evaluate((el) => el.selectionStart), value.length)
        }
        await field.fill('1\n2\n3\n4\n5\n6\n7\n8\n9\n10')
        await page.keyboard.press('End')
        await page.keyboard.type(' ab')
        await painted(field, rgb)
        await field.fill('Sample')
        if (context === 'welcome') {
          await button('Send question').tap()
          await page.locator('article .prose').waitFor()
        } else {
          await button('Open menu').tap()
          await button('New chat').tap()
          await page.locator('.welcome .composer').waitFor()
          assert(await focused(), 'New chat focused the old, unmounted field')
          await painted(field, rgb)
        }
      }
      console.log(
        engine.name(),
        dark ? 'dark' : 'light',
        'empty, English, Arabic, scrolled, follow-up and new chat passed',
      )
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
;(async () => {
  for (const engine of process.argv.includes('--webkit') ? [webkit] : [chromium]) await test(engine)
})().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
