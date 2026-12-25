// Optional LITERT_FIXTURE is the 3,486,040,064-byte native gemma-4-E4B-it.litertlm file.
// Without it we exercise the same import flow with a small metadata fixture.
const { chromium, webkit, devices } = require('playwright')
const express = require('express')
const { once } = require('node:events')
const assert = require('node:assert/strict')
const { statSync } = require('node:fs')
const { resolve } = require('node:path')
async function main() {
  const app = express()
  app.get('/api/status', (_, res) => res.json({ model: null, index: 'guides' }))
  app.post('/api/qa', (_, res) => res.sendStatus(204))
  app.use(express.static(resolve(process.env.PWA_DIST || 'dist')))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const url = 'http://127.0.0.1:' + server.address().port
    for (const engine of [webkit, chromium]) {
      const browser = await engine.launch(
        engine === webkit && process.env.WEBKIT_EXECUTABLE
          ? { executablePath: process.env.WEBKIT_EXECUTABLE }
          : {},
      )
      try {
        const p = await browser.newPage({ ...devices['iPhone 15 Pro Max'] })
        const calls = [],
          errors = []
        p.on('pageerror', (err) => errors.push(err.name))
        p.on('request', (req) => {
          if (!req.url().startsWith(url + '/') || req.url().includes('/runtime/litert-'))
            calls.push(req.method())
        })
        await p.addInitScript(() => {
          const slice = Blob.prototype.slice
          window.readSizes = []
          Blob.prototype.slice = function (start, end, ...args) {
            if (this.size === 3486040064) window.readSizes.push(end - start)
            return slice.call(this, start, end, ...args)
          }
        })
        await p.goto(url)
        await p.evaluate(() => navigator.serviceWorker.ready)
        await p.getByLabel('On-device model').selectOption('imported')
        const picker = p.getByLabel('Local model file')
        const file = process.env.LITERT_FIXTURE
        const header = Buffer.alloc(8192)
        header.write('LITERTLM')
        header.writeUInt32LE(1, 8)
        header.writeBigUInt64LE(5008n, 24)
        header.write('tf_lite_prefill_decode', 280)
        if (file) assert.equal(statSync(file).size, 3486040064)
        await picker.setInputFiles(
          file || { name: 'gemma-4-E4B-it.litertlm', buffer: header, mimeType: 'application/octet-stream' },
        )
        await p.getByText(/native Gemma 4 E4B/).waitFor({ timeout: 15000 })
        assert(await p.getByRole('button', { name: 'Import model', exact: true }).isDisabled())
        if (file) assert.deepEqual(await p.evaluate(() => window.readSizes), [16384])
        assert(await p.getByRole('button', { name: /View Gemma 4 E2B-IT GGUF/ }).isVisible())
        const button = p.getByRole('button', { name: /View Gemma 4 E4B-IT GGUF/ })
        await button.scrollIntoViewIfNeeded()
        if (process.env.IMPORT_SCREENSHOT && engine === webkit)
          await p.screenshot({ path: process.env.IMPORT_SCREENSHOT })
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        await button.click()
        await p.getByRole('button', { name: 'Use from Files', exact: true }).waitFor()
        await p.getByLabel('On-device model').selectOption('imported')
        await picker.setInputFiles({
          name: 'broken.litertlm',
          buffer: Buffer.alloc(8),
          mimeType: 'application/octet-stream',
        })
        await p.getByText(/incomplete/).waitFor()
        await p.getByRole('button', { name: /View Qwen3/ }).click()
        assert(await p.getByRole('button', { name: 'Download model' }).isEnabled())
        assert.deepEqual(calls, [])
        assert.deepEqual(errors, [])
        console.log(
          engine.name(),
          file ? 'verified full native E4B file' : 'fixture',
          'preflight and recovery passed',
        )
      } finally {
        await browser.close()
      }
    }
  } finally {
    server.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
