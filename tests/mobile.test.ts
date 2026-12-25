import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listenForLibrary, saveMobileFile, openedLibrary, releaseOffer } from '../web/src/mobileFiles.ts'
import { describeNativeModel, generateLocal, pickLocalModel } from '../web/src/mobileModel.ts'
import { deviceReader } from '../web/src/mobileSpeech.ts'
import { supportsSIMD } from '../web/src/modelAssets.ts'
import { readFile, readdir } from 'node:fs/promises'

test('shipped UI modules avoid regular expression lookbehind on iOS 15.4 through 16.3', async () => {
  const dir = new URL('../web/src/', import.meta.url)
  for (const file of await readdir(dir, { recursive: true })) {
    if (/\.tsx?$/.test(file))
      assert.doesNotMatch(await readFile(new URL(file, dir), 'utf8'), /\(\?<[=!]/, file)
  }
})

test('a paused Arabic reading retries only its own phrase and ignores late callbacks', async () => {
  const calls: string[] = []
  const stopped: string[] = []
  const results: ((value: { completed: boolean }) => void)[] = []
  const reader = deviceReader('ar', 1.15, {
    async languages() {
      return { languages: ['ar'] }
    },
    speak({ id, language, text, speed }) {
      assert.equal(language, 'ar')
      assert.equal(text, 'سلام')
      assert.equal(speed, 1.15)
      assert.match(id, /^[a-z0-9-]{1,64}$/)
      calls.push(id)
      return new Promise((resolve) => results.push(resolve))
    },
    async stop({ id }) {
      stopped.push(id)
    },
  })
  const first = reader.play('سلام')
  reader.stop()
  reader.stop()
  const second = reader.play('سلام')
  assert.notEqual(calls[0], calls[1])
  assert.deepEqual(stopped, [calls[0]])
  results[0]({ completed: true })
  assert.equal(await first, false)
  results[1]({ completed: true })
  assert.equal(await second, true)
  reader.stop()
  assert.deepEqual(stopped, [calls[0]])
  const interrupted = reader.play('سلام')
  results[2]({ completed: false })
  await assert.rejects(interrupted)
})

test('speech and search detect missing WebAssembly SIMD before fetching weights', (t) => {
  assert.equal(supportsSIMD(), true)
  t.mock.method(WebAssembly, 'validate', () => false)
  assert.equal(supportsSIMD(), false)
})

test('mobile export allows only the four file types produced here and preserves all binary data', async () => {
  const contents = Uint8Array.from({ length: 2 * 3 * 8192 + 5 }, (_, i) => i % 256)
  const blob = new Blob([contents])
  const sent: { name: string; mimeType: string; base64: string }[] = []
  const writer = {
    async saveFile(file: (typeof sent)[number]) {
      sent.push(file)
      return { saved: file.name !== 'CopticGPT.pptx' }
    },
  }
  for (const name of [
    'CopticGPT.docx',
    'CopticGPT.xlsx',
    'CopticGPT.pptx',
    'copticgpt.zip',
    'coptic-agent.zip',
  ]) {
    assert.equal(await saveMobileFile(name, blob, writer), !name.endsWith('.pptx'))
    const saved = sent.at(-1)!
    assert.equal(saved.name, name)
    assert.equal(
      saved.mimeType.startsWith(
        name.endsWith('.zip') ? 'application/zip' : 'application/vnd.openxmlformats-',
      ),
      true,
    )
    assert.deepEqual(Buffer.from(saved.base64, 'base64'), Buffer.from(contents))
  }
  for (const name of [
    '../../CopticGPT.pptx',
    'document.pdf',
    'CopticGPT.exe',
    '__proto__',
    'file://example.docx',
  ]) {
    await assert.rejects(saveMobileFile(name, blob, writer))
  }
  await assert.rejects(saveMobileFile('CopticGPT.docx', new Blob([]), writer))
  await assert.rejects(
    saveMobileFile('CopticGPT.docx', new Blob([new Uint8Array(8 * 1024 * 1024 + 1)]), writer),
  )
  assert.equal(sent.length, 5)
})

test('opening an offline library reads bounded chunks, releases handles and rejects malformed files', async () => {
  const data = Buffer.alloc(1024 * 1024 + 23, 173)
  const offer = { id: 'f-5749', name: 'library.e5pack', size: data.length }
  let reads = 0,
    finished = 0
  const reader = {
    async read({ id, offset, length }: { id: string; offset: number; length: number }) {
      assert.equal(id, offer.id)
      assert(length > 0 && length <= 512 * 1024)
      assert.equal(offset, reads++ * 512 * 1024)
      return { base64: data.subarray(offset, offset + length).toString('base64') }
    },
    async finish({ id }: { id: string }) {
      assert.equal(id, offer.id)
      finished++
    },
  }
  const signal = new AbortController().signal
  const progress: number[] = []
  const file = await openedLibrary(offer, signal, (x) => progress.push(x), reader)
  assert.equal(file.name, offer.name)
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), data)
  assert.equal(progress.at(-1), 1)
  assert.equal(reads, 3)
  assert.equal(finished, 1)
  for (const change of [
    { size: 0 },
    { size: 2 ** 31 },
    { id: 'file:///x' },
    { name: './a.e5pack' },
    { name: 'a.pdf' },
  ]) {
    await assert.rejects(openedLibrary({ ...offer, ...change }, signal, () => {}, reader))
  }
  assert.equal(reads, 3)
  await assert.rejects(
    openedLibrary(offer, signal, () => {}, {
      ...reader,
      async read() {
        return { base64: 'AA==' }
      },
    }),
  )
  assert.equal(finished, 2)
  reads = 0
  const stop = new AbortController()
  await assert.rejects(
    openedLibrary(offer, stop.signal, () => stop.abort(), reader),
    { name: 'AbortError' },
  )
  assert.equal(reads, 1)
  assert.equal(finished, 3)
})

test('Files openings replace expired offers and ignore stale native callbacks', async () => {
  const page = Object.assign(new EventTarget(), { hidden: false })
  const seen: (string | undefined)[] = []
  const failures: string[] = []
  const released: string[] = []
  const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
  const offer = { id: 'old', name: 'old.e5pack', size: 2048 }
  const next = { ...offer, id: 'next', name: 'next.e5pack' }
  let emit!: (event: { error?: string }) => void
  let removed = false
  let pending: () => Promise<Partial<typeof offer>> = async () => offer
  const stop = listenForLibrary(
    (file) => seen.push(file?.id),
    (message) => failures.push(message),
    {
      async addListener(event, fn) {
        assert.equal(event, 'available')
        emit = fn
        return { async remove() { removed = true } }
      },
      pending: () => pending(),
      async finish({ id }) { released.push(id) },
    },
    page,
  )
  await tick()
  assert.deepEqual(seen, ['old'])
  let late!: (file: typeof offer) => void
  pending = () => new Promise((resolve) => { late = resolve })
  page.dispatchEvent(new Event('visibilitychange'))
  pending = async () => next
  emit({})
  await tick()
  late(offer)
  emit({ error: 'multiple' })
  await tick()
  assert.deepEqual(seen, ['old', 'next'])
  assert.match(failures[0], /one Epignosis/)
  pending = async () => ({})
  emit({ error: 'expired' })
  await tick()
  assert.deepEqual(seen, ['old', 'next', undefined])
  assert.match(failures[1], /expired/)
  pending = async () => ({ ...offer, name: '../unsafe.e5pack' })
  emit({ error: 'arbitrary private filename' })
  await tick()
  assert.deepEqual(released, ['old'])
  assert(!failures.join('').includes('arbitrary private filename'))
  stop?.()
  emit({})
  await tick()
  assert(removed)
  assert.deepEqual(released, ['old'])
})

test('retry cleanup by offer ID without releasing a newer selection', async () => {
  const ids: string[] = []
  await releaseOffer({ id: 'claimed', name: 'local.e5pack', size: 1024 }, {
    async read() { throw new Error('No read without consent') },
    async finish({ id }) {
      ids.push(id)
      if (ids.length === 1) throw new Error('Listener interrupted')
    },
  })
  assert.deepEqual(ids, ['claimed', 'claimed'])
})

test('a canceled native import waits for cleanup and honors a commit already completed', async () => {
  for (const installed of [false, true]) {
    const stop = new AbortController()
    let cancels = 0
    let settled = false
    let release!: () => void
    const pending = pickLocalModel(stop.signal, {
      async pick() {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        return { installed, size: 1234 }
      },
      async cancel() {
        cancels++
      },
    }).finally(() => {
      settled = true
    })
    stop.abort()
    stop.abort()
    await Promise.resolve()
    assert.equal(cancels, 1)
    assert.equal(settled, false)
    release()
    assert.equal((await pending)?.size, installed ? 1234 : undefined)
  }
  const token = new AbortController()
  let calls = 0
  const engine = {
    async pick() {
      calls++
      return { installed: false }
    },
    async cancel() {
      calls++
    },
  }
  await pickLocalModel(token.signal, engine)
  token.abort()
  await assert.rejects(pickLocalModel(token.signal, engine), { name: 'AbortError' })
  assert.equal(calls, 1)
})

test('native LiteRT passes only local instructions and turns, hides internal output and respects cancellation', async () => {
  assert.equal(describeNativeModel({ installed: false }), undefined)
  assert.equal(
    describeNativeModel({ installed: true, size: 34, name: 'private-file.litertlm' })?.name,
    'On-device LiteRT',
  )
  assert.equal(
    describeNativeModel({ installed: true, size: 3486040064, name: 'gemma-4-E4B-it.litertlm' })?.name,
    'Gemma 4 E4B · LiteRT',
  )
  const messages = [
    { role: 'system', content: 'On-device instructions' },
    { role: 'user', content: 'A short question' },
  ]
  const stop = new AbortController()
  let calls = 0,
    cancels = 0
  const engine = {
    async generate(request: { system: string; prompt: string }) {
      calls++
      assert.deepEqual(request, { system: messages[0].content, prompt: messages[1].content })
      if (calls === 2) stop.abort()
      return { text: '<think>internal</think> Answer' }
    },
    async cancel() {
      cancels++
    },
  }
  assert.equal(await generateLocal(messages, stop.signal, engine), 'Answer')
  await assert.rejects(generateLocal(messages, stop.signal, engine), { name: 'AbortError' })
  await assert.rejects(generateLocal(messages, stop.signal, engine), { name: 'AbortError' })
  assert.equal(calls, 2)
  assert.equal(cancels, 1)
})
