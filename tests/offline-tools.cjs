// Build the PWA first. See docs/ANDROID.md for the optional Playwright setup.
// node tests/offline-tools.cjs [--webkit] [--all-guides]
// Only a loopback server is used. The production service worker must cache
// the full app before the browser disconnects. No model files are needed.
const { chromium, webkit, devices } = require('playwright')
const { resolve } = require('node:path')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { readFile } = require('node:fs/promises')
const express = require('express')
const zip = require('jszip')
const { guides } = require('../web/src/library.ts')
const { orthodoxyChapters, orthodoxyGuides, orthodoxyReadings } = require('../web/src/orthodoxyGuides.ts')
const root = resolve(process.env.PWA_DIST || 'dist')
const wk = process.argv.includes('--webkit')
const full = process.argv.includes('--all-guides')
const faults = []

async function main() {
  const browser = await (wk ? webkit : chromium).launch(
    wk && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {},
  )
  const app = express()
  let disconnected = false
  app.use((req, res, next) => {
    if (disconnected) {
      // Chromium's separate update checker can contact sw.js even when the
      // page is offline. Reject all requests, including update checks.
      if (req.path !== '/sw.js') faults.push('Offline request reached the server: ' + req.path)
      return res.sendStatus(503)
    }
    next()
  })
  app.get('/api/status', (_req, res) => res.json({ index: 'guides', model: null, stage: 'tester' }))
  app.post('/api/qa', (_req, res) => res.sendStatus(204))
  app.use(express.static(root))
  const server = app.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    const context = await browser.newContext({
      ...devices['iPhone 15 Pro Max'],
      acceptDownloads: true,
      locale: 'en-US',
    })
    const page = await context.newPage()
    page.on('pageerror', (error) => faults.push(error.message))
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (
        /^https?:$/.test(url.protocol) &&
        (url.origin !== origin || url.pathname.startsWith('/runtime/') || url.pathname === '/api/ask')
      )
        faults.push('Unexpected request ' + url.pathname)
    })
    page.setDefaultTimeout(30000)
    const button = (name, where = page) => where.getByRole('button', { name, exact: true })
    const open = async (name) => {
      await button('Open menu').click()
      await button(name, page.locator('aside')).click()
    }
    const dialog = page.locator('dialog[open]')
    const checkWidth = async (label) => {
      const problems = await page.evaluate(() => {
        const panel = document.querySelector('dialog[open]')
        const container = panel || document.querySelector('main')
        const candidates = [
          document.documentElement,
          container,
          ...container.querySelectorAll(
            '.dialogContent,.offlineScripture,.calendarFields,.passageField,.verseList,.thread,.offlineCalendar,.studyCourse,.composer,.createDocument,.exportFormats',
          ),
        ]
        const wrapped = [...container.querySelectorAll('.passageField button, .editionChoice button')]
          .filter((el) => {
            const label = document.createRange()
            label.selectNodeContents(el)
            const lines = [...label.getClientRects()].map((rect) => Math.round(rect.top))
            return new Set(lines).size > 1 || (el.clientWidth && el.scrollWidth > el.clientWidth + 1)
          })
          .map((el) => 'Wrapped or clipped label ' + el.textContent)
        return candidates
          .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
          .map((el) => (el.className || el.tagName) + ' ' + el.scrollWidth + '/' + el.clientWidth)
          .concat(wrapped)
      })
      if (problems.length) {
        console.log('Horizontal overflow', label, problems)
        faults.push(label + ' overflow ' + problems.join())
      }
    }
    await page.goto(origin, { waitUntil: 'domcontentloaded' })
    await button('CopticGPT Offline').waitFor()
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 30000 })
    const cached = await page.evaluate(async () => {
      const name = (await caches.keys()).find((n) => /^coptic-[0-9a-f]{16}$/.test(n))
      return (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname)
    })
    for (const file of ['en', 'ar', 'cop', 'fathers']) assert(cached.includes('/bible/' + file + '.json.gz'))
    assert(cached.includes('/fonts/NotoSansCoptic-Regular.ttf'))
    assert(cached.includes('/fonts/OFL.txt'))
    for (let i = 0; i < 8; i++) assert(cached.includes('/bible/early-' + i + '.json.gz'))
    assert(cached.some((path) => path.includes('earlySearch.worker')))
    assert(cached.some((path) => path.includes('document.worker')))
    await context.setOffline(true)
    disconnected = true
    await page.reload({ waitUntil: 'domcontentloaded' })
    await button('CopticGPT Offline').waitFor()
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    await checkWidth('iPhone home')
    await page.setViewportSize({ width: 320, height: 680 })
    await checkWidth('320px home')
    console.log(wk ? 'WebKit' : 'Chromium', 'fully cached and offline')
    await open('Study library')
    await page.getByRole('dialog', { name: 'Study library' }).waitFor()
    assert(
      await dialog.evaluate((el) => el.contains(document.activeElement)),
      'Focus should move into study library',
    )
    assert.equal(await button('Study guides', dialog).getAttribute('aria-pressed'), 'true')
    assert(await button('Early Church writings', dialog).isVisible())
    const list = dialog.locator('.dialogContent > button.row:has(> span)')
    assert.equal(await list.count(), 60)
    assert.deepEqual(
      await list.locator('span').evaluateAll((nodes) => nodes.map((el) => el.firstChild.textContent)),
      guides.map((g) => g.question),
    )
    const course = dialog.locator('.studyCourse')
    await course.locator(':scope > summary').click()
    const chapters = course.locator('details')
    assert.equal(await chapters.count(), orthodoxyChapters.length)
    assert.deepEqual(
      await chapters.locator('button.row span').allTextContents(),
      orthodoxyGuides.map((g) => g.question),
    )
    await chapters.first().locator('summary').click()
    await checkWidth('study library')
    await chapters.first().locator('button.row').first().click()
    const guide = orthodoxyGuides[0]
    const card = page.locator('article').first()
    await card.waitFor()
    assert.equal(await card.locator('.prose').textContent(), guide.answer)
    const ref = orthodoxyReadings.get(guide.id)
    const reading = card.locator('.guideReading')
    assert.equal(await reading.locator('summary').textContent(), 'Read ' + ref)
    await reading.locator('summary').click()
    await reading.locator('p[lang=en]').first().waitFor()
    await button('العربية', reading).click()
    await reading.locator('p[lang=ar][dir=rtl]').first().waitFor()
    await button('Coptic', reading).click()
    await reading.locator('p[lang=cop][dir=ltr]').first().waitFor()
    assert.equal(
      await page.evaluate(async () => (await document.fonts.load('16px Coptic', 'ⲠⲒⲤⲀϪⲒ')).length),
      1,
    )
    await checkWidth('guide passage')
    for (const next of full ? [...guides.slice(1), guides[0]] : [orthodoxyGuides.at(-1), guides[0]]) {
      await open('Study library')
      await dialog.getByLabel('Search guides').fill(next.question)
      // A course title may also occur in every lesson's source line.
      const row = await list
        .locator('span')
        .evaluateAll(
          (nodes, title) => nodes.findIndex((node) => node.firstChild.textContent === title),
          next.question,
        )
      assert.notEqual(row, -1, next.question)
      await list.nth(row).click()
      await card.locator('.user').filter({ hasText: next.question }).waitFor()
      assert.equal(await card.locator('.prose').textContent(), next.answer)
      const passage = orthodoxyReadings.get(next.id)
      if (passage) assert.equal(await reading.locator('summary').textContent(), 'Read ' + passage)
    }
    console.log(
      '60 guide labels, 48 ordered lessons and trilingual guide reading passed',
      full ? '(opened all 60)' : '',
    )
    await open('Offline tools')
    const scripture = dialog.getByRole('region', { name: 'Bible and Church Fathers' })
    const tool = scripture.getByLabel('Bible tool')
    const reference = scripture.getByLabel('Passage reference')
    const verses = scripture.locator('.verseList')
    const openInChat = button('Open in offline chat', scripture)
    await scripture.waitFor()
    await checkWidth('offline tools')
    await reference.fill('1 John 5:16')
    await button('Read', scripture).click()
    await verses.locator('p[lang=en]').waitFor()
    assert.equal(await verses.locator('strong').textContent(), '1 John 5:16')
    const original = await verses.textContent()
    await button('Practice from memory', scripture).click()
    assert.equal(await button('Reveal words', scripture).getAttribute('aria-pressed'), 'true')
    assert.match(await verses.textContent(), /____/)
    await button('Reveal words', scripture).click()
    assert.equal(await verses.textContent(), original)
    await reference.fill('4 John 5:16')
    await reference.press('Enter')
    await scripture.getByRole('status').filter({ hasText: 'Check the book' }).waitFor()
    assert.equal(await verses.count(), 0, 'Invalid reference must clear prior result')
    assert.equal(await openInChat.count(), 0)
    await button('العربية', scripture).click()
    assert.equal(await button('العربية', scripture).getAttribute('aria-pressed'), 'true')
    await reference.fill('١ يوحنا ٥:١٦')
    await button('Read', scripture).click()
    await verses.locator('p[lang=ar][dir=rtl]').waitFor()
    assert.equal(await verses.locator('strong').textContent(), '1 يوحنا 5:16')
    await tool.selectOption('words')
    await checkWidth('keyword search')
    const words = scripture.getByLabel('Bible keywords')
    await words.fill('أحب الله العالم')
    await button('Search', scripture).click()
    await verses.locator('strong').first().waitFor()
    assert.equal(await verses.locator('strong').first().textContent(), 'يوحنا 3:16')
    await button('English', scripture).click()
    await words.fill('world, GOD loved')
    await button('Search', scripture).click()
    await verses.locator('strong').first().waitFor()
    assert.equal(await verses.locator('strong').first().textContent(), 'John 3:16')
    await button('Coptic', scripture).click()
    await words.fill('ⲧⲁⲣⲭⲏ ⲡⲓⲥⲁϫⲓ')
    await button('Search', scripture).click()
    await verses.locator('p[lang=cop]').waitFor()
    assert.equal(await verses.locator('strong').textContent(), 'John 1:1 · Coptic')
    await tool.selectOption('passage')
    await reference.fill('Genesis 1:1')
    await button('Read', scripture).click()
    await scripture.getByRole('status').filter({ hasText: 'New Testament only' }).waitFor()
    assert.equal(await openInChat.count(), 0)
    await reference.fill('Acts 19:40–41')
    await button('Read', scripture).click()
    await scripture.getByRole('status').filter({ hasText: 'missing' }).waitFor()
    assert.equal(await verses.locator('strong').textContent(), 'Acts 19:40 · Coptic')
    assert.equal(await verses.locator('p[lang=cop]').count(), 1)
    await tool.selectOption('parallel')
    await reference.fill('1 John 5:16-17')
    await button('Read', scripture).click()
    await verses.locator('strong').nth(3).waitFor()
    assert.deepEqual(await verses.locator('strong').allTextContents(), [
      '1 John 5:16',
      '1 يوحنا 5:16',
      '1 John 5:17',
      '1 يوحنا 5:17',
    ])
    await checkWidth('parallel')
    const compare = scripture.getByLabel('Editions to compare')
    await compare.selectOption({ label: 'All three editions' })
    await button('Read', scripture).click()
    await verses.locator('strong').nth(5).waitFor()
    assert.deepEqual(await verses.locator('p').evaluateAll((nodes) => nodes.map((n) => n.lang)), [
      'en',
      'ar',
      'cop',
      'en',
      'ar',
      'cop',
    ])
    assert.match(await verses.locator('p[lang=cop]').first().textContent(), /ⲈϢⲰⲠ/)
    assert.equal(await verses.locator('strong').nth(5).textContent(), '1 John 5:17 · Coptic')
    await verses.focus()
    assert.equal(await verses.getAttribute('aria-label'), 'Bible verses')
    await checkWidth('three editions')
    console.log('English, Arabic and Bohairic Coptic references, word searches and parallel readings passed')
    await openInChat.click()
    await page.locator('article').nth(1).waitFor()
    assert.match(await page.locator('article .prose').nth(1).textContent(), /1 يوحنا 5:17/)
    await checkWidth('parallel chat')
    await open('Offline tools')
    await tool.selectOption('fathers')
    await reference.fill('1 John 5:16')
    await button('Find', scripture).click()
    await verses.locator('li').first().waitFor()
    assert.equal(await verses.locator('li').count(), 16)
    assert.match(await verses.textContent(), /Augustine of Hippo/)
    assert.match(await verses.textContent(), /Ambrose of Milan/)
    assert.match(await verses.textContent(), /John Cassian/)
    await checkWidth('Fathers')
    console.log('16 offline references for 1 John 5:16 passed')
    await dialog.locator('summary').filter({ hasText: 'Coptic calendar, Synaxarium' }).click()
    const calendar = dialog.getByRole('region', { name: 'Calendar and prayer tools' })
    const date = calendar.getByLabel('Gregorian date')
    await date.fill('2027-01-07')
    await calendar.getByText('29 Kiahk 1743 AM', { exact: true }).waitFor()
    assert.match(await calendar.innerText(), /Nativity of Christ/)
    const day = calendar.getByLabel('Day', { exact: true })
    await day.fill('١٦')
    assert.equal(await date.inputValue(), '2026-12-25')
    await calendar.getByLabel('Month').selectOption('13')
    await day.fill('6')
    assert.equal(await date.inputValue(), '2027-09-11')
    await calendar.getByLabel('Year AM').fill('1742')
    assert.equal(await date.inputValue(), '')
    assert.match(await calendar.innerText(), /only five days/)
    await calendar.getByLabel('Agpeya hour').selectOption({ label: 'Sixth Hour' })
    assert.match(await calendar.innerText(), /Around noon/)
    assert.match(await calendar.innerText(), /Matthew 27:33/)
    await checkWidth('calendar')
    await openInChat.click()
    const articles = page.locator('article')
    await articles.nth(2).waitFor()
    assert.equal(await articles.nth(2).locator('.sources > div').count(), 16)
    assert.match(await articles.nth(2).innerText(), /Ambrose of Milan/)
    console.log('Calendar conversion, Synaxarium, Agpeya and opening the Fathers in chat passed')
    const office = articles.nth(1).locator('.createDocument')
    await office.locator('summary').click()
    await checkWidth('exports')
    for (const [format, part] of [
      ['docx', 'word/document.xml'],
      ['pptx', 'ppt/presentation.xml'],
      ['xlsx', 'xl/workbook.xml'],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        office
          .locator('.exportFormats button')
          .filter({ hasText: '.' + format })
          .click(),
      ])
      assert.equal(file.suggestedFilename(), 'CopticGPT.' + format)
      const pkg = await zip.loadAsync(await readFile(await file.path()), { checkCRC32: true })
      assert(pkg.file(part), part)
      const entries = pkg.file(/\.xml$/)
      const xml = (await Promise.all(entries.map((item) => item.async('string')))).join(' ')
      assert.match(xml, /1 John 5:16/)
      assert.match(xml, /يوحنا/)
      assert.match(xml, /World English Bible/)
      assert.match(xml, /Van Dyck/)
      assert.match(xml, /Bohairica/)
      assert.match(xml, /ⲈϢⲰⲠ/)
      assert.equal(await office.locator('a[download]').getAttribute('download'), 'CopticGPT.' + format)
      console.log(format, 'offline download, structure, trilingual content and citations passed')
    }
    const ask = page.getByLabel('Ask a question')
    const prompts = [
      ['John 1:1', /Word/],
      ['Read 1 John 5:16 in Coptic', /ⲈϢⲰⲠ/],
      ['١ يوحنا ٥:١٦', /يوحنا 5:16/],
      ['Fathers on 1 John 5:16', /cross-references/],
      ['Coptic date for January 7, 2027', /29 Kiahk 1743/],
      ['When do we pray the Sixth Hour?', /noon/],
      ['Search the Fathers for unmixed union', /unmixed union/i],
    ]
    for (const [question, check] of prompts) {
      const n = await articles.count()
      await ask.fill(question)
      await button('Send question').click()
      const answer = articles.nth(n).locator('.prose')
      await answer.waitFor()
      const text = await answer.textContent()
      assert.match(text, check, question + ' => ' + text.slice(-260))
      assert.equal(await articles.nth(n).locator('h3 small').textContent(), 'Offline')
      if (question.includes('unmixed union')) {
        const link = articles.nth(n).locator('.sources a').filter({ hasText: 'Letter 39' })
        assert.match(await link.first().getAttribute('href'), /commons\.wikimedia\.org.*&page=296$/)
      }
    }
    await checkWidth('offline conversation')
    const expected = await articles.locator('.prose').allTextContents()
    assert.equal(expected.length, 3 + prompts.length)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await button('CopticGPT Offline').waitFor()
    await button('Open menu').click()
    await page
      .locator('aside .recent')
      .getByRole('button', { name: guides[0].question, exact: true })
      .first()
      .click()
    await articles.nth(expected.length - 1).waitFor()
    assert.deepEqual(await articles.locator('.prose').allTextContents(), expected)
    assert.equal(await articles.nth(2).locator('.sources>div').count(), 16)
    await checkWidth('offline history')
    console.log(prompts.length, 'offline composer turns and complete conversation replay passed')
    assert.deepEqual(faults, [])
  } finally {
    await browser.close()
    server.closeAllConnections()
    server.close()
  }
}
main().catch((error) => {
  console.error(error.stack?.slice(0, 1100))
  process.exitCode = 1
})
