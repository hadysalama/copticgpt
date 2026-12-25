// PWA_DIST=/path/to/web/dist node tests/early-writings.cjs [--chromium | --webkit]
// Exercise the real bundled library on loopback. No model or network service is needed.
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { resolve } = require('node:path')
const express = require('express')
const { chromium, webkit, devices } = require('playwright')

const title = 'First Letter to Nestorius (Epistle 2, CPG 5302)'
const edition = 'Pusey, LFC 47 (1881), pp. lviii–lx'
const author = 'Cyril of Alexandria'
const button = (root, name) => root.getByRole('button', { name, exact: true })

async function checkLayout(page, dialog) {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [430, 932],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate((n) => {
      document.documentElement.classList.toggle('large', n === 320)
      document.documentElement.dataset.theme = n === 390 ? 'light' : 'dark'
    }, width)
    const fits = await dialog.evaluate(async (root) => {
      await document.fonts.ready
      const bounds = root.getBoundingClientRect()
      const scroll = root.querySelector('.earlyShelf, .earlyPage')
      return (
        bounds.left >= 0 &&
        bounds.right <= innerWidth &&
        bounds.bottom <= innerHeight &&
        root.scrollWidth <= root.clientWidth + 1 &&
        root.scrollHeight <= root.clientHeight + 1 &&
        scroll.scrollWidth <= scroll.clientWidth + 1 &&
        scroll.clientHeight > 130 &&
        [...root.querySelectorAll('button, select')].every((el) => el.getBoundingClientRect().height >= 43)
      )
    })
    assert(fits, 'Reader overflows or controls are too small at ' + width)
  }
}

async function checkSearch(page, dialog) {
  const query = 'unmixed union'
  const search = dialog.getByRole('searchbox')
  const matches = dialog.getByRole('region', { name: 'Text matches' })
  const reader = dialog.locator('.earlyPage')
  const passage = reader.locator('.earlyPassage')
  const title = /Letter 39 to John of Antioch/
  const checkPage = async (leaf) => {
    const url = new URL(await reader.getByRole('link').getAttribute('href'))
    assert.equal(url.origin, 'https://commons.wikimedia.org')
    assert.equal(url.searchParams.get('page'), String(leaf))
    return url.href
  }
  assert.equal(await search.getAttribute('maxlength'), '160')
  await search.fill('letter 39 john antioch')
  await dialog.getByRole('button', { name: title }).click()
  await passage.waitFor()
  await checkPage(295)
  await button(dialog, 'Back to writings').click()

  // Changing the field mid-search must immediately restore title filtering.
  await search.fill('syntheticNoMatchMarker')
  await search.press('Enter')
  await search.fill(query)
  await dialog.getByRole('switch', { name: 'Offline only' }).waitFor()
  assert.equal(await dialog.locator('.earlyRow').count(), 0)
  await button(dialog, 'Search text').click()
  const hit = matches.getByRole('button', { name: title }).filter({ hasText: /unmixed union/i })
  await hit.waitFor({ timeout: 30000 })
  assert.match(await hit.innerText(), /p\. 252 · Quoted Eastern confession, conclusion/)
  await checkLayout(page, dialog)
  await hit.click()
  assert.match(await passage.innerText(), /unmixed union/i)
  const url = await checkPage(296)
  assert.equal(await reader.locator('h4').innerText(), 'p. 252 · Quoted Eastern confession, conclusion')
  await button(dialog, 'Next section').click()
  assert.match(await reader.locator('h4').innerText(), /response to the confession/)
  await button(dialog, 'Back to results').click()
  assert.equal(await search.inputValue(), query)
  assert(await hit.evaluate((el) => document.activeElement === el))
  await button(dialog, 'Back to titles').click()
  await dialog.getByRole('switch', { name: 'Offline only' }).waitFor()
  await search.press('Enter')
  await hit.click({ timeout: 30000 })
  await button(dialog, 'Open in chat').click()
  const answer = page.locator('article').last()
  assert.match(await answer.locator('.prose').innerText(), /unmixed union/i)
  assert.equal(await answer.locator('.sources a').first().getAttribute('href'), url)
}

async function read(page) {
  await button(page, 'CopticGPT Offline').waitFor()
  await button(page, 'Offline guide & tools').click()
  await button(page.locator('dialog[open]'), 'Early Church writings').click()
  const dialog = page.getByRole('dialog', { name: 'Early Church writings' })
  const search = dialog.getByRole('searchbox', { name: 'Search by title or author' })
  const filter = dialog.getByRole('switch', { name: 'Offline only' })
  const shelf = dialog.getByRole('region', { name: 'Writings' })
  const rows = shelf.getByRole('button')
  await search.waitFor()
  assert.equal(await filter.getAttribute('aria-checked'), 'true')
  assert((await rows.count()) >= 30)
  const labels = await rows.allTextContents()
  assert.equal(new Set(labels).size, labels.length, 'Editions must be distinguishable before opening')
  assert.equal(await shelf.getByRole('link').count(), 0)
  await checkLayout(page, dialog)
  await filter.click()
  const links = shelf.getByRole('link')
  assert((await links.count()) + (await rows.count()) >= 330)
  assert(
    await links.evaluateAll(
      (items) =>
        items.length > 0 &&
        items.every(
          (a) => a.protocol === 'https:' && a.target === '_blank' && a.relList.contains('noreferrer'),
        ),
    ),
  )
  await checkLayout(page, dialog)
  await search.fill('syntheticNoMatchMarker')
  await button(dialog, 'Reset search').click()
  assert.equal(await filter.getAttribute('aria-checked'), 'true')

  // Leave the catalog well below the first row and verify keyboard return too.
  const last = rows.last()
  await last.evaluate((el) => {
    el.parentElement.scrollTop = el.parentElement.scrollHeight
  })
  const scroll = await shelf.evaluate((el) => el.scrollTop)
  assert(scroll > 0)
  // A missing volume must leave a working way back and a retry, never a
  // partial chat answer. The second request reads the real bundled asset.
  await page.route('**/bible/early-*.json*', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await last.click()
  await dialog.getByRole('alert').waitFor()
  assert(await button(dialog, 'Open in chat').isDisabled())
  await button(dialog, 'Try again').click()
  await dialog.locator('.earlyPassage').waitFor()
  await button(dialog, 'Back to writings').click()
  assert(await last.evaluate((el) => document.activeElement === el))
  assert(Math.abs((await shelf.evaluate((el) => el.scrollTop)) - scroll) < 2)

  const query = 'nestorius CYRIL 5302'
  await search.fill(query)
  assert.equal(await rows.count(), 1)
  await rows.first().click()
  await dialog.getByRole('heading', { name: title, exact: true }).waitFor()
  await dialog.getByText(author, { exact: true }).waitFor()
  const source = dialog.getByRole('link', { name: edition, exact: true })
  const url = await source.getAttribute('href')
  assert.match(url, /^https:\/\//)
  await dialog.getByRole('heading', { name: 'p. lviii', exact: true }).waitFor()
  assert.equal(await dialog.locator('.earlyPage h4').innerText(), 'p. lviii')
  await checkLayout(page, dialog)
  const previous = button(dialog, 'Previous section')
  const next = button(dialog, 'Next section')
  assert(await previous.isDisabled())
  const passage = dialog.locator('.earlyPassage')
  const first = await passage.textContent()
  await dialog.locator('.earlyPage').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await next.click()
  await dialog.getByRole('heading', { name: 'p. lix', exact: true }).waitFor()
  assert.equal(await dialog.locator('.earlyPage').evaluate((el) => el.scrollTop), 0)
  const second = await passage.textContent()
  assert(first && second && first !== second)
  await dialog.getByRole('combobox', { name: 'Choose a section' }).selectOption({ label: 'p. lx' })
  assert(await next.isDisabled())
  await previous.click()
  assert.equal(await passage.textContent(), second)
  await button(dialog, 'Back to writings').click()
  assert.equal(await search.inputValue(), query)
  await rows.first().click()
  await next.click()
  await button(dialog, 'Open in chat').click()
  await dialog.waitFor({ state: 'hidden' })
  const chat = page.locator('article').last()
  assert.equal(await chat.locator('h3 small').innerText(), 'Offline')
  assert.equal(await chat.locator('.prose').textContent(), second)
  const citation = chat.locator('.sources a').first()
  assert.equal(await citation.getAttribute('href'), new URL(url).href)
  assert.equal(await citation.locator('bdi').textContent(), [author, title, edition, 'p. lix'].join(' · '))
  await button(page, 'Offline guide & tools').click()
  await button(page.locator('dialog[open]'), 'Early Church writings').click()
  await checkSearch(page, dialog)
}

async function test(engine, origin) {
  const ios = engine === webkit
  const browser = await engine.launch(
    ios && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {},
  )
  const failures = []
  try {
    const context = await browser.newContext({
      ...devices[ios ? 'iPhone 15 Pro Max' : 'Pixel 7'],
      locale: 'en-US',
      serviceWorkers: 'block',
    })
    await context.route('**/*', (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin === origin && request.method() === 'GET') {
        if (url.pathname === '/api/status') return route.fulfill({ json: { index: 'guides', model: null } })
        if (!url.pathname.startsWith('/api/') && !url.href.includes('syntheticNoMatchMarker'))
          return route.continue()
      }
      failures.push('Unexpected network request')
      return route.abort()
    })
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    page.on('pageerror', (error) => failures.push(error.name))
    await page.goto(origin)
    await read(page)
    await context.close()
    assert.deepEqual(failures, [])
    console.log(
      engine.name(),
      'Early Church writings, navigation, mobile layout and offline citations passed',
    )
  } finally {
    await browser.close()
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
