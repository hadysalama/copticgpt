// Run separately from the node:test suite. See docs/ANDROID.md for the optional Playwright dependency.
const { chromium, devices } = require('playwright')
const assert = require('node:assert/strict')
const zip = require('jszip')
const { readFile } = require('node:fs/promises')
const base = new URL(process.env.PWA_URL || 'https://copticgpt-stage-personaldev99.vercel.app').origin
const withModel = process.argv.includes('--model')

async function main() {
  const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] })
  const context = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true })
  const page = await context.newPage()
  const client = await context.newCDPSession(page)
  page.setDefaultTimeout(15000)
  const errors = [],
    posts = [],
    offlineTraffic = []
  let generating = false
  const button = (name) => page.getByRole('button', { name, exact: true })
  const settings = async () => {
    await button('Open menu').click()
    await button('Settings').click()
    await page.locator('.installApp').waitFor()
  }
  const ask = async (question) => {
    await page.getByLabel('Ask a question').fill(question)
    const hit = await button('Send question').evaluate((b) => {
      const box = b.getBoundingClientRect()
      const target = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return b.contains(target) ? 'ok' : target?.tagName
    })
    assert.equal(hit, 'ok', 'The center of Send is covered by ' + hit)
    await button('Send question').click()
  }
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (r) => {
    if (!generating || !r.url().startsWith('http')) return
    const url = new URL(r.url())
    if (r.method() !== 'GET' || url.origin !== base || url.pathname !== '/cross.png')
      offlineTraffic.push(url.pathname)
  })
  page.on('response', (r) => {
    if (generating && r.url() === base + '/cross.png' && !r.fromServiceWorker()) errors.push('Uncached logo')
  })
  // No data is shared with an actual target, inference service or search tool.
  await context.addInitScript(() => {
    window.testShares = []
    Object.defineProperty(navigator, 'share', {
      value: async (d) => {
        window.testShares.push({ ...d, gesture: navigator.userActivation.isActive })
      },
    })
  })
  await context.route('**/api/qa', (route) => route.fulfill({ status: 204 }))
  await context.route('**/api/ask', async (route) => {
    const payload = route.request().postDataJSON()
    posts.push(payload)
    const result = {
      kind: 'AI',
      question: payload.question,
      consent: payload.consent,
      answer: 'Practice mercy. [1]\n\nDiscuss the Good Samaritan. [1]',
      sources: ['Luke 10:25–37'],
      links: ['https://example.org/read'],
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/x-ndjson',
      body: JSON.stringify({ result }) + '\n',
    })
  })
  try {
    const home = await page.goto(base, { waitUntil: 'domcontentloaded' })
    assert.equal(home.status(), 200)
    await page.locator('.mode[aria-label="CopticAgent"]').waitFor({ timeout: 25000 })
    await settings()
    await page.getByText('Study guides ready offline').waitFor({ timeout: 45000 })
    const status = await client.send('Page.getInstallabilityErrors')
    assert.deepEqual(status.installabilityErrors, [])
    const assets = await page.evaluate(async () => {
      const cache = await caches.open((await caches.keys()).find((k) => k.startsWith('coptic-')))
      return (await cache.keys()).map((r) => new URL(r.url).pathname)
    })
    assert(
      assets.includes('/index.html') &&
        assets.some((u) => u.endsWith('.wasm')) &&
        !assets.some((u) => u.startsWith('/api/')),
    )
    if (await button('Installation steps').count()) await button('Installation steps').click()
    else await button('Install CopticGPT').click()
    await page.getByLabel('Android installation').waitFor()
    await button('Check for updates').click()
    await page.getByText('Checked for updates.').waitFor()
    console.log('Chromium', browser.version(), 'install checks passed, cached assets', assets.length)
    await button('Close').click()
    const modes = ['CopticAgent', 'CopticGPT', 'CopticDeepResearch', 'CopticGPT Offline']
    for (const [i, code] of ['agent', 'ai', 'deep', 'offline'].entries()) {
      await page.locator('.mode').click()
      const options = page.locator('.modeOption')
      assert.deepEqual(
        (await options.allInnerTexts()).map((t) => t.split('\n')[0]),
        modes,
      )
      await options.nth(i).click()
      if (code === 'offline') break
      for (const width of [320, 360, 390, 412]) {
        await page.setViewportSize({ width, height: 800 })
        const sizes = await page
          .locator('.mode, .webToggle, button[aria-label="Send question"]')
          .evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().toJSON()))
        assert.equal(sizes.length, 3)
        assert(sizes.every((r) => r.left >= 0 && r.right <= width && r.width >= 24))
      }
      await button('Web').click()
      await ask('Make a document on the Good Samaritan.')
      await page.locator('article').nth(i).waitFor()
      assert.equal(posts.length, i + 1, 'Each tap should submit exactly one question')
      assert.match(posts.at(-1).consent, /\/allow-retention$/)
      assert.equal(posts.at(-1).workflow, code)
      assert.equal(posts.at(-1).web, true)
      assert.deepEqual(posts.at(-1).history, [])
    }
    assert.equal(await button('Web').count(), 0)
    assert(
      await page
        .locator('article h3 img')
        .first()
        .evaluate((img) => img.complete && img.naturalWidth > 0 && img.getBoundingClientRect().width >= 20),
    )
    for (const [i, label] of ['Plain text', 'CopticGPT link'].entries()) {
      await button('Share or copy answer').first().click()
      await page.getByText(label, { exact: true }).click()
      await page.waitForFunction((n) => window.testShares.length === n, i + 1)
    }
    const shares = await page.evaluate(() => window.testShares)
    assert(shares.every((s) => s.gesture))
    assert(shares[0].text.includes('Practice mercy.'))
    assert(shares[1].url.startsWith(base + '/#share/'))
    const shared = await context.newPage()
    await shared.goto(shares[1].url)
    await shared
      .getByText(/Practice mercy/)
      .first()
      .waitFor()
    assert.equal(await shared.getByText(/Practice mercy/).count(), 1)
    await shared.close()
    for (const [label, part] of [
      ['Word', 'word/document.xml'],
      ['PowerPoint', 'ppt/presentation.xml'],
      ['Spreadsheet', 'xl/workbook.xml'],
    ]) {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('.exportFormats button', { hasText: label }).click(),
      ])
      const contents = await zip.loadAsync(await readFile(await download.path()))
      assert(contents.file(part))
      console.log(download.suggestedFilename(), 'contains', part)
    }
    assert.equal(
      await page.evaluate(() => JSON.parse(localStorage.getItem('coptic.chats'))[0].turns.length),
      3,
    )
    await page.reload()
    await page.locator('.mode[aria-label="CopticAgent"]').waitFor()
    await page.locator('.mode').click()
    await page.locator('.modeOption').nth(3).click()
    if (withModel) {
      await button('Download model').click()
      await page.getByRole('progressbar').waitFor({ timeout: 45000 })
      await page.locator('.offlineModel').waitFor({ state: 'detached', timeout: 130000 })
      console.log('Downloaded and verified the model')
    }
    await context.setOffline(true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.mode[aria-label="CopticGPT Offline"]').waitFor()
    if (withModel) {
      await page.locator('.offlineModel').waitFor({ state: 'detached' })
      const start = Date.now()
      generating = true
      await ask('At what time is the Sixth Hour prayer? Answer in one sentence.')
      await page.locator('article .prose').waitFor({ timeout: 150000 })
      assert((await page.locator('article .prose').innerText()).trim())
      assert.deepEqual(offlineTraffic, [])
      generating = false
      console.log('Offline answer in', Date.now() - start, 'ms')
      await settings()
      await button('Remove model').click()
      await page.locator('dialog').getByText('Offline model removed.').waitFor()
      await button('Close').click()
      await page.reload()
    }
    await button('Browse study guides').click()
    await page.locator('dialog button.row').filter({ hasText: 'What does John 1:1 mean?' }).click()
    await page.locator('article .prose').waitFor()
    assert.equal(posts.length, 3)
    assert.deepEqual(errors, [])
    console.log('Offline reopening and local guide passed')
  } finally {
    await browser.close()
  }
}
main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
