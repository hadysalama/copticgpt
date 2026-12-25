// Run after npm run build. BOOK_PACK imports a real private snapshot.
// For an updated pack, set BOOK_SNAPSHOT to the matching library.sqlite.
// Add --expanded when testing the separately verified four-edition supplement.
// Optional SEMANTIC_FILES is a local mirror of the pinned search assets.
// No user text, file names or model prompts are sent to a server.
const express = require('express')
const { chromium, webkit, devices } = require('playwright')
const { resolve } = require('node:path')
const { gzipSync } = require('node:zlib')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const { semanticFiles } = require('../web/src/semanticCore.ts')
const wk = process.argv.includes('--webkit')
const full = process.env.BOOK_PACK
const mirror = full?.endsWith('.e5pack') && process.env.SEMANTIC_FILES
const expanded = process.argv.includes('--expanded')
if (expanded) assert(full, 'Set BOOK_PACK to the expanded local snapshot')
function expectedCounts() {
  if (!process.env.BOOK_SNAPSHOT)
    return expanded
      ? { titles: 954, records: 53988, passages: 268020 }
      : { titles: 950, records: 53583, passages: 266004 }
  assert(full && process.env.BOOK_SNAPSHOT.endsWith('/library.sqlite'))
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(resolve(process.env.BOOK_SNAPSHOT), { readOnly: true })
  try {
    const row = db.prepare('SELECT format,titles,records,passages FROM snapshot').get()
    assert.equal(row.format, 'epignosis-library-v1')
    assert.equal(db.prepare('SELECT count(*) n FROM docs').get().n, row.records)
    return row
  } finally {
    db.close()
  }
}
const counts = expectedCounts()
const archive = (count = 2, rows = count) => {
  const en = {
    title: 'Example English',
    body: 'Practice mercy.\nAnother thought.',
    locations: ['p. 5', 'p. 6'],
    topics: 'Learning mercy',
  }
  const ar = { title: 'مثال', body: 'الصَّلَاة بداية الطريق.', locations: ['section 30'], topics: 'الصلاة' }
  const list = [
    { format: 'epignosis-library-v1', records: count, titles: 2, passages: count + Math.ceil(count / 2) },
  ]
  for (let i = 0; i < rows; i++) list.push(i % 2 ? ar : en)
  return {
    name: 'example.jsonl.gz',
    mimeType: 'application/gzip',
    buffer: gzipSync(list.map((x) => JSON.stringify(x)).join('\n')),
  }
}

async function main() {
  const errors = []
  let disconnected = false
  const app = express()
  app.use((req, res, next) => {
    if (disconnected) {
      if (req.path !== '/sw.js') errors.push('Network dependency after disconnect')
      return res.sendStatus(503)
    }
    next()
  })
  app.get('/api/status', (_, res) =>
    res.json({ model: mirror ? 'fixture/free' : null, index: 'guides', stage: 'tester' }),
  )
  app.post('/api/qa', (_, res) => res.sendStatus(204))
  if (mirror)
    app.get('/fixture/:n', (req, res) => {
      const asset = semanticFiles[Number(req.params.n)]
      if (!asset) return res.sendStatus(404)
      res.sendFile(resolve(mirror, asset.path))
    })
  app.use(express.static(resolve(process.env.PWA_DIST || 'dist')))
  const server = app.listen(0, '127.0.0.1')
  let browser
  try {
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    browser = await (wk ? webkit : chromium).launch(
      wk && process.env.WEBKIT_EXECUTABLE ? { executablePath: process.env.WEBKIT_EXECUTABLE } : {},
    )
    const ctx = await browser.newContext({ ...devices['iPhone 15 Pro Max'], locale: 'en-US' })
    const page = await ctx.newPage()
    page.setDefaultTimeout(25000)
    page.on('pageerror', (err) => errors.push(err.name))
    page.on('crash', () => errors.push('Page crash'))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (/^https?:$/.test(url.protocol) && (url.origin !== origin || url.pathname === '/api/ask')) {
        errors.push('Unexpected remote use')
        return route.abort()
      }
      return route.continue()
    })
    if (mirror)
      await page.addInitScript(
        (urls) => {
          const fetch = window.fetch.bind(window)
          window.fetch = (url, opts) =>
            urls.includes(String(url))
              ? fetch('/fixture/' + urls.indexOf(String(url)), opts)
              : fetch(url, opts)
        },
        semanticFiles.map((a) => a.url),
      )
    const btn = (name, scope = page) => scope.getByRole('button', { name, exact: true })
    const area = page.locator('.myBooks')
    const choose = async (file) => {
      const opened = page.waitForEvent('filechooser')
      await area.getByRole('button', { name: /^(Import|Replace) library from Files/ }).click()
      await (await opened).setFiles(file)
    }
    const open = async () => {
      await btn('Open menu').click()
      await btn('Offline tools', page.locator('aside')).click()
      await page.locator('summary').filter({ hasText: 'My offline books' }).click()
      await area.waitFor()
    }
    const width = async () => {
      assert(
        await area.evaluate((el) =>
          [el, el.closest('dialog'), ...el.querySelectorAll('button,.passageField,.myBookAnswers')]
            .filter(Boolean)
            .every((x) => x.clientWidth + 2 >= x.scrollWidth),
        ),
      )
    }
    const summary = () =>
      page.evaluate(async () => {
        const req = indexedDB.open('epignosis-private-books-v1')
        const db = await new Promise((resolve) => (req.onsuccess = () => resolve(req.result)))
        const cmd = db.transaction('library', 'readonly').objectStore('library')
        const meta = cmd.get('current'),
          parts = cmd.count()
        const value = await new Promise(
          (resolve) => (parts.onsuccess = () => resolve({ meta: meta.result, parts: parts.result })),
        )
        db.close()
        return value
      })
    const query = async (term) => {
      await area.getByLabel('Search my offline books').fill(term)
      const started = Date.now()
      await btn('Search', area).click()
      const list = area.locator('.myBookAnswers details')
      await list.first().waitFor({ timeout: 90000 })
      await list.first().locator('summary').click()
      assert(
        await list
          .first()
          .locator('p')
          .evaluate((el) => el.textContent.length > 6),
      )
      console.log('Local matches', await list.count(), Date.now() - started, 'ms')
    }
    await page.goto(origin)
    if (mirror) {
      await page.locator('button.mode[aria-label="CopticAgent"]').waitFor()
      await page.getByLabel('Ask a question').fill('Search my books for mercy')
      await btn('Send question').click()
      await page.getByText(/import a library file first/).waitFor()
      await page.getByLabel('Ask a question').fill('')
      assert.deepEqual(errors, [])
    }
    await btn('CopticGPT Offline').waitFor()
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    if (!mirror) {
      await ctx.setOffline(true)
      disconnected = true
      await page.reload({ waitUntil: 'domcontentloaded' })
    }
    await open()
    await btn('Import library from Files', area).waitFor()
    await choose(archive())
    const done = area.getByText('Your books are ready offline.')
    await area.locator('[role="status"]').filter({ hasNotText: 'Preparing books' }).first().waitFor()
    assert(await done.isVisible(), await area.locator('[role="status"]').first().textContent())
    const original = await summary()
    assert.equal(original.meta.titles, 2)
    await choose(archive(3, 2))
    await area.getByText(/Choose an intact/).waitFor()
    assert.deepEqual(await summary(), original)
    await choose(archive(60000))
    await btn('Cancel library import', area).click()
    await area.getByText('Import canceled.').waitFor()
    assert.deepEqual(await summary(), original)
    await query('mercy')
    assert.equal(await area.locator('.myBookAnswers details p').first().textContent(), 'Practice mercy.')
    console.log(wk ? 'WebKit' : 'Chromium', 'corrupt file and cancellation preserved the original')
    if (full) {
      const started = Date.now()
      await choose(resolve(full))
      const progress = setInterval(async () => {
        const amount = await area
          .locator('progress')
          .first()
          .getAttribute('value', { timeout: 500 })
          .catch(() => undefined)
        if (amount != null) console.log('Import', Math.floor(Number(amount) * 100) + '%')
      }, 15000)
      try {
        await done
          .or(area.getByText(/could not|intact Epignosis|browser storage|storage before importing/))
          .first()
          .waitFor({ timeout: 900000 })
        assert(await done.isVisible(), 'Full library import failed')
      } finally {
        clearInterval(progress)
      }
      const { meta, parts } = await summary()
      assert.equal(meta.titles, counts.titles)
      assert.equal(meta.records, counts.records)
      assert.equal(meta.passages, counts.passages)
      assert.equal(meta.semantic, full.endsWith('.e5pack'))
      console.log(
        'Imported',
        meta.titles,
        meta.passages,
        meta.bytes,
        'bytes',
        parts,
        'parts',
        Date.now() - started,
        'ms',
      )
    }
    if (mirror) {
      await area.getByRole('button', { name: /Download search model/ }).click()
      await area.getByText(/search model is ready offline/i).waitFor({ timeout: 180000 })
      await ctx.setOffline(true)
      disconnected = true
    }
    await page.reload({ waitUntil: 'domcontentloaded' })
    await btn('CopticGPT Offline').waitFor()
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    await page.setViewportSize({ width: 320, height: 720 })
    await open()
    await area.getByLabel('Search my offline books').waitFor()
    if (mirror) await area.getByLabel('Include matches by meaning').waitFor()
    await query('mercy')
    await width()
    await query('الصلاة')
    if (mirror) {
      await area.getByText(/Related passages and keyword matches/).waitFor()
      await area.getByLabel('Include matches by meaning').uncheck()
      await query('mercy')
      await area.getByText('Keyword matches', { exact: true }).waitFor()
    }
    if (full) {
      if (expanded) {
        const headings = area.locator('.myBookAnswers details summary')
        for (const [q, check, notice] of [
          ['Malaty on Tobit 1:1', /Tobit .*p\. 28$/, /chapter commentary/],
          ['تفسير طوبيا ١٤', /Tobit .*p\. 183$/, /بداية تفسير/],
          ['تفسير يشوع بن سيراخ ٥١', /Sirach .*p\. 832$/, /بداية تفسير/],
          ['Explain 3 Maccabees 1', /Introduction and Scripture · p\. 3$/, /introduction/],
        ]) {
          await query(q)
          assert.equal(await headings.count(), 1)
          assert.match(await headings.first().textContent(), check)
          await area.getByText(notice).first().waitFor()
        }
        await query('Sirach 24:1')
        assert.equal(await headings.count(), 2)
        assert.match(await headings.nth(0).textContent(), /Sirach .*p\. 501$/)
        assert.match(await headings.nth(1).textContent(), /Reflection on Sirach 24 .*p\. 1$/)
        await width()
        console.log('Arabic chapter openings, limited introduction and English meditation passed')
      }
      if (counts.titles >= 1003) {
        await query('unmixed union')
        const cyril = area.locator('.myBookAnswers details').filter({ hasText: 'Letter 39 to John' }).first()
        assert.match(await cyril.locator('summary').textContent(), /p\. 252 · /)
        assert.match(await cyril.locator('p').textContent(), /unmixed union/i)
        console.log('Verified the printed page for Cyril of Alexandria, Letter 39')
      }
      for (const ref of ['ECF commentary on 1 John 5:16', '١ يوحنا ٥:١٦']) {
        await query(ref)
        const matches = area.locator('.myBookAnswers details')
        assert.equal(await matches.count(), 16)
        const headings = await matches.locator('summary').allTextContents()
        assert.match(headings[0], /Augustine .*p\. 30$/)
        assert.match(headings[1], /Ambrose .*p\. 337$/)
        assert.match(headings[2], /Cassian .*p\. 419$/)
        assert.equal(new Set(headings).size, 16)
        assert(
          await matches
            .locator('p')
            .evaluateAll((items) => items.every((el) => el.textContent.trim().length > 10)),
        )
        await width()
      }
    }
    await width()
    await btn('Open passage in offline chat', area).first().click()
    const turns = page.locator('article .prose')
    await turns.first().waitFor()
    if (full) assert(await page.locator('article a[href^="https://ccel.org/ccel/schaff/npnf106/"]').count())
    for (const [i, question] of ['Search my books for mercy', 'اسأل مكتبتي عن الصلاة'].entries()) {
      await page.getByLabel('Ask a question').fill(question)
      await btn('Send question').click()
      await turns.nth(i + 1).waitFor({ timeout: 90000 })
      assert(
        await turns
          .nth(i + 1)
          .evaluate((el) => el.textContent.length > 6 && !el.textContent.includes('No matching passages')),
      )
    }
    if (full) {
      await page.getByLabel('Ask a question').fill('Can you pull all commentary on 1 John 5:16?')
      await btn('Send question').click()
      await btn('Search my books for 1 John 5:16').click()
      await area.locator('.myBookAnswers details').first().waitFor()
      const readings = area.locator('.myBookAnswers details')
      assert.equal(await readings.count(), 19)
      const headers = await readings.locator('summary').allTextContents()
      assert.match(headers[16], /Tadros .*p\. 54$/)
      assert.match(headers[17], /Fekry .*p\. 54$/)
      assert.match(headers[18], /Lamei .*p\. 30$/)
      assert.match(await readings.nth(16).locator('p').textContent(), /leading to death/i)
      await query('تفسير أبونا تادرس على رسالة يوحنا الأولى ٥:١٦')
      assert.equal(await readings.count(), 1)
      assert.match(await readings.first().locator('summary').textContent(), /Tadros .*p\. 54$/)
      await btn('Close', page.locator('dialog[open]')).click()
      console.log('Opened 16 early and 3 modern pages, then an Arabic request restricted to Malaty')
    }
    await open()
    await btn('Remove library', area).click()
    await btn('Keep books', area).click()
    await btn('Remove library', area).click()
    await btn('Remove imported books', area).click()
    await area.getByText(/removed from this browser/).waitFor()
    assert.equal((await summary()).parts, 0)
    assert.deepEqual(errors, [])
    console.log('Offline reload, bilingual queries, local chat, layout and removal passed')
  } finally {
    await browser?.close()
    server.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
