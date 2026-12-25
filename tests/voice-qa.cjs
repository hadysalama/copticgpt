// Optional browser integration. Run against a production build with --live to use
// the public assets, or set VOICE_FIXTURES to a folder of pinned assets by path.
// No microphone is accessed. The audio under test comes from the neural voice.
const { resolve } = require('node:path')
const { chromium, webkit, devices } = require('playwright')
const assert = require('node:assert/strict')
const express = require('express')
const assets = require('../web/src/voiceAssets.json')
const wk = process.argv.includes('--webkit')
const live = process.argv.includes('--live')
// In --mobile mode serve the packaged assets from loopback and block all
// non-packaged requests after installation. No service worker or Cache API.
const mobile = process.argv.includes('--mobile')
const piper = !process.argv.includes('--kokoro')
const fixtures = process.env.VOICE_FIXTURES
assert(live || fixtures, 'Provide VOICE_FIXTURES or explicitly pass --live to download the pinned assets.')
const app = express()
app.use((req, res, next) => {
  res.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' https: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  )
  next()
})
app.get('/api/status', (_, res) =>
  res.json({
    stage: 'tester',
    model: 'test',
    models: [{ id: 'test', name: 'Test', reasoning: false }],
    books: 1,
    index: 'guides',
  }),
)
app.post('/api/qa', (_, res) => res.sendStatus(204))
app.get('/fixture/:id', (req, res) => {
  const part = assets[Number(req.params.id)]
  if (!fixtures || !part) return res.sendStatus(404)
  return res.sendFile(resolve(fixtures, part.path))
})
app.use(express.static(resolve(process.env.PWA_DIST || 'dist')))
const server = app.listen(0, '127.0.0.1', async () => {
  const b = await (wk ? webkit : chromium).launch(
    wk
      ? { executablePath: process.env.WEBKIT_EXECUTABLE }
      : { args: ['--autoplay-policy=no-user-gesture-required'] },
  )
  try {
    const page = await b.newPage({
      ...devices['iPhone 15 Pro Max'],
      serviceWorkers: mobile ? 'block' : 'allow',
    })
    page.setDefaultTimeout(22000)
    const faults = []
    page.on('pageerror', (e) => faults.push(e.name))
    let submitted = false
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname !== '/api/qa') submitted = true
    })
    const external = []
    let disconnected = false
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url())
      if (mobile && disconnected && (u.pathname.startsWith('/fixture/') || u.pathname.startsWith('/api/')))
        return route.abort()
      if (u.hostname === '127.0.0.1' || u.protocol === 'blob:') return route.continue()
      external.push(u.hostname)
      if (live && route.request().method() === 'GET' && assets.some((a) => a.url === u.href))
        return route.continue()
      return route.abort()
    })
    await page.addInitScript(
      ({ assets, live, sampleRate, wk, mobile }) => {
        if (mobile) {
          delete Navigator.prototype.serviceWorker
          Object.defineProperty(window, 'caches', { value: undefined })
        }
        const orig = window.fetch
        window.fetch = (input, opts) => {
          const n = assets.findIndex((asset) => asset.url === String(input) && asset.url.startsWith('https'))
          return orig(n !== -1 && !live ? '/fixture/' + n : input, opts)
        }
        const start = AudioBufferSourceNode.prototype.start
        const sounds = []
        AudioBufferSourceNode.prototype.start = function (...args) {
          if (this.buffer && this.buffer.sampleRate === sampleRate)
            sounds.push(new Float32Array(this.buffer.getChannelData(0)))
          return start.apply(this, args)
        }
        window.testSounds = sounds
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: {
            getUserMedia: async () => {
              if (window.denyMic) throw new DOMException('Permission denied', 'NotAllowedError')
              const context = new AudioContext()
              const dest = context.createMediaStreamDestination()
              const buf = context.createBuffer(
                1,
                sounds.reduce((n, s) => n + s.length, 0),
                sampleRate,
              )
              let i = 0
              for (const a of [...sounds]) {
                buf.getChannelData(0).set(a, i)
                i += a.length
              }
              const player = context.createBufferSource()
              player.buffer = buf
              player.connect(dest)
              player.start(context.currentTime + 0.3)
              window.testStream = dest.stream
              await context.resume()
              return dest.stream
            },
          },
        })

        // Headless WPE provides a silent track across audio contexts. Feed the actual
        // synthesized waveform into its microphone source node in the recording context.
        if (wk)
          AudioContext.prototype.createMediaStreamSource = function () {
            const node = this.createBufferSource()
            const data = sounds[0]
            const buffer = this.createBuffer(1, data.length, sampleRate)
            buffer.getChannelData(0).set(data)
            node.buffer = buffer
            node.start(this.currentTime + 0.3)
            return node
          }
      },
      { assets, live, sampleRate: piper ? 16000 : 24000, wk, mobile },
    )
    const button = (name) => page.getByRole('button', { name, exact: true })
    await page.goto('http://127.0.0.1:' + server.address().port)
    if (mobile) {
      assert(await page.evaluate(() => !navigator.serviceWorker?.controller && !window.caches))
      assert.equal(await page.locator('meta[http-equiv="Content-Security-Policy"]').count(), 1)
    } else {
      await page.evaluate(() => navigator.serviceWorker.ready)
      await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    }
    console.log(mobile ? 'Bundled runtime' : 'PWA installed', wk ? 'WebKit' : 'Chrome')
    assert.equal(external.length, 0)
    await button('Set up dictation').click()
    assert.equal(external.length, 0)
    for (const model of ['Whisper', piper ? 'Piper' : 'Kokoro']) {
      await button('Download ' + model).click()
      await page.waitForFunction(() => !document.querySelector('.voiceProgress'), null, { timeout: 180000 })
      const message = await page.locator('.voiceSettings [role=status]').textContent()
      console.log(message)
      assert.match(message, /is ready/)
    }
    await button('Close').click()
    await page.evaluate(() =>
      localStorage.setItem(
        'coptic.chats',
        JSON.stringify([
          {
            id: 'recorded',
            turns: [
              {
                question: 'Please greet me',
                answer: 'Peace be with you. Please tell me about the Gospel of Mark.',
                kind: 'AI',
                sources: [],
              },
            ],
          },
        ]),
      ),
    )
    const downloads = external.length
    disconnected = true
    if (!mobile) await page.context().setOffline(true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await button('Dictate a question').waitFor()
    console.log('Offline reload done')
    await button('Open menu').click()
    await button('Please greet me').click()
    const t0 = Date.now()
    await button('Read aloud').click()
    await page.waitForFunction(
      () => window.testSounds.length || document.querySelector('.voiceFeedback'),
      {},
      { timeout: 140000 },
    )
    const outcome = await page.evaluate(() => ({
      audio: window.testSounds.map((a) => a.length),
      error: document.querySelector('.voiceFeedback')?.textContent ?? '',
    }))
    console.log('First audio in', Date.now() - t0, 'ms', outcome)
    assert(outcome.audio[0] > 2400)
    await button('Pause reading').click()
    await button('Resume reading').click()
    await button('Stop reading').click()
    const draft = page.getByLabel('Ask a question', { exact: true })
    await draft.fill('Question')
    await page.evaluate(() => {
      window.denyMic = true
    })
    await button('Dictate a question').click()
    await page.getByText(/Allow microphone access/).waitFor()
    assert.equal(await draft.inputValue(), 'Question')
    await page.evaluate(() => {
      window.denyMic = false
    })
    await button('Dictate a question').click()
    await button('Finish dictation').waitFor()
    await button('Cancel dictation').click()
    assert(await page.evaluate(() => window.testStream.getTracks().every((t) => t.readyState === 'ended')))
    assert.equal(await draft.inputValue(), 'Question')
    await button('Dictate a question').click()
    await button('Finish dictation').waitFor()
    assert(await page.locator('button.send').isDisabled())
    await page.waitForTimeout(5250)
    await button('Finish dictation').click()
    await button('Dictate a question').waitFor({ timeout: 125000 })
    const result = await draft.inputValue()
    assert.match(result, /^Question .*(peace|gospel|mark)/i)
    assert(!submitted)
    assert.equal(external.length, downloads)
    assert.deepEqual(faults, [])
    assert(await page.evaluate(() => window.testStream.getTracks().every((t) => t.readyState === 'ended')))
    await button('Open menu').click()
    await button('Settings').click()
    await button('Voice').click()
    await button('Remove downloaded voices and dictation').click()
    await button('Close').click()
    await button('Set up dictation').waitFor()
    if (!live) assert.equal(external.length, 0)
    console.log(
      'Offline playback, pause, stop, permission denial, cancellation, speech recognition and removal passed.',
    )
  } catch (e) {
    console.log(String(e).slice(0, 510))
    process.exitCode = 1
  } finally {
    await b.close()
    server.close()
  }
})
