import captureURL from './voiceCapture.worklet.js?url&no-inline'
import { useSyncExternalStore } from 'react'
import { mono16k, speechLanguage, speechParts, type SpeechInput, type SpeechOutput } from './voiceCore.ts'
import { getVoiceStatus } from './voiceStorage.ts'
import { canUseRuntime } from './modelAssets.ts'
import { deviceReader, hasDeviceSpeech } from './mobileSpeech.ts'

let worker: Worker | undefined
let engine: SpeechInput['type'] | undefined
let idle: ReturnType<typeof setTimeout> | undefined
let currentCancel: (() => void) | undefined
function releaseWorker() {
  clearTimeout(idle)
  worker?.terminate()
  worker = undefined
  engine = undefined
}

async function infer(payload: SpeechInput, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!canUseRuntime()) throw Error('Missing app cache')
  clearTimeout(idle)
  if (engine !== payload.type) releaseWorker()
  worker ??= new Worker(new URL('./voiceEngine.worker.ts', import.meta.url), {
    type: 'module',
    name: 'On-device speech',
  })
  engine = payload.type
  const task = worker
  return new Promise<SpeechOutput>((resolve, reject) => {
    const done = () => {
      signal.removeEventListener('abort', cancel)
      task.onmessage = null
      task.onerror = null
      task.onmessageerror = null
      clearTimeout(timer)
    }
    const cancel = () => {
      done()
      releaseWorker()
      reject(new Error('Speech interrupted'))
    }
    const timer = setTimeout(cancel, 120000)
    signal.addEventListener('abort', cancel, { once: true })
    task.onerror = (e) => {
      e.preventDefault()
      cancel()
    }
    task.onmessageerror = cancel
    task.onmessage = ({ data }: MessageEvent<SpeechOutput>) => {
      if (data.type === 'error') return cancel()
      done()
      idle = setTimeout(releaseWorker, 60000)
      resolve(data)
    }
    task.postMessage(payload, payload.type === 'dictation' ? [payload.samples.buffer] : [])
  })
}

type AudioState = {
  recorderId?: string
  recording?: 'permission' | 'recording' | 'converting'
  owner?: string
  playback?: 'loading' | 'playing' | 'paused'
}
let state: AudioState = {}
const listeners = new Set<() => void>()
const update = (next: AudioState) => {
  state = next
  listeners.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}
export const useAudioState = () => useSyncExternalStore(subscribe, () => state)
export const useDictating = () => useSyncExternalStore(subscribe, () => !!state.recording)
export function cancelAudio() {
  currentCancel?.()
}
export function cancelOwnedAudio(id: string) {
  if (state.owner === id || state.recorderId === id) cancelAudio()
}
export function releaseAudio() {
  cancelAudio()
  releaseWorker()
}

type Capture = { finish: () => void }
let capture: Capture | undefined
export function stopCapture() {
  capture?.finish()
}
export async function startCapture(recorderId: string) {
  if (state.recording) return
  cancelAudio()
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioWorkletNode || !globalThis.AudioContext)
    throw Error('Microphone recording is unavailable in this browser.')
  const controller = new AbortController()
  let media: MediaStream | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let recorder: AudioWorkletNode | undefined
  let context: AudioContext | undefined
  const chunks: Float32Array[] = []
  const closeMic = () => {
    clearTimeout(timer)
    source?.disconnect()
    recorder?.disconnect()
    recorder?.port.close()
    media?.getTracks().forEach((t) => t.stop())
  }
  const cancel = () => {
    controller.abort()
    closeMic()
    void context?.close().catch(() => {})
    if (currentCancel === cancel) {
      capture = currentCancel = undefined
      update({})
    }
  }
  const hidden = () => {
    if (document.hidden) cancel()
  }
  document.addEventListener('visibilitychange', hidden)
  window.addEventListener('pagehide', cancel, { once: true })
  currentCancel = cancel
  update({ recorderId, recording: 'permission' })
  try {
    context = new AudioContext()
    const { signal } = controller
    await Promise.all([context.resume(), context.audioWorklet.addModule(captureURL)])
    signal.throwIfAborted()
    media = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      video: false,
    })
    signal.throwIfAborted()
    source = context.createMediaStreamSource(media)
    recorder = new AudioWorkletNode(context, 'coptic-capture', {
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    const sampleRate = context.sampleRate
    const track = media.getAudioTracks()[0]
    if (!track || track.readyState !== 'live') throw Error('No microphone')
    await new Promise<void>((resolve, reject) => {
      let size = 0
      const finish = () => {
        if (signal.aborted || state.recording !== 'recording') return
        update({ recorderId, recording: 'converting' })
        closeMic()
        resolve()
      }
      recorder!.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (signal.aborted || state.recording !== 'recording') return
        chunks.push(data)
        size += data.length
        if (size >= 90 * sampleRate) finish()
      }
      recorder!.onprocessorerror = () => reject(Error('Recording failed'))
      track.addEventListener('ended', finish, { once: true })
      signal.addEventListener('abort', () => resolve(), { once: true })
      source!.connect(recorder!)
      recorder!.connect(context!.destination)
      capture = { finish }
      update({ recorderId, recording: 'recording' })
      timer = setTimeout(finish, 90000)
    })
    signal.throwIfAborted()
    void context.close().catch(() => {})
    context = undefined
    if (!chunks.length) throw Error('No speech detected')
    const pcm = new Float32Array(chunks.reduce((length, block) => length + block.length, 0))
    let offset = 0
    for (const block of chunks) {
      pcm.set(block, offset)
      offset += block.length
    }
    chunks.length = 0
    const samples = mono16k([pcm], sampleRate)
    const result = await infer({ type: 'dictation', samples, language: getVoiceStatus().language }, signal)
    signal.throwIfAborted()
    if (result.type !== 'dictation' || !result.text) throw Error('No speech detected')
    return result.text
  } catch (e) {
    if (controller.signal.aborted) return
    if (e instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(e.name))
      throw Error('Allow microphone access in your browser to dictate.')
    if (e instanceof DOMException && e.name === 'NotFoundError') throw Error('No microphone is available.')
    if (e instanceof Error && e.message === 'No speech detected')
      throw Error('No speech detected. Try again closer to the microphone.')
    throw Error('Could not transcribe. Try again or check the Whisper download.')
  } finally {
    document.removeEventListener('visibilitychange', hidden)
    window.removeEventListener('pagehide', cancel)
    closeMic()
    chunks.length = 0
    void context?.close().catch(() => {})
    if (currentCancel === cancel) {
      capture = currentCancel = undefined
      update({})
    }
  }
}

export const localVoices = () =>
  globalThis.speechSynthesis?.getVoices().filter((v) => v.localService === true) ?? []
export function deviceVoice(language: string) {
  return localVoices().find((v) => v.lang.toLowerCase().split(/[-_]/)[0] === language)
}

let toggle: (() => void) | undefined
export function toggleReading() {
  toggle?.()
}
export async function speak(owner: string, text: string, languageHint = '') {
  if (state.recording) return
  if (state.owner === owner) {
    toggleReading()
    return
  }
  cancelAudio()
  const options = getVoiceStatus()
  const language = speechLanguage(text, languageHint)
  const voice = deviceVoice(language)
  const neural =
    language !== 'en' || options.preferred === 'device'
      ? null
      : options.piper && (options.preferred !== 'kokoro' || !options.reading)
        ? 'piper'
        : options.reading
          ? 'reading'
          : null
  const reader = !neural && hasDeviceSpeech ? deviceReader(language, options.speed) : undefined
  if (!neural && !voice && !reader)
    throw Error(
      language === 'en'
        ? 'Choose a voice in Voice settings to hear this answer.'
        : 'Install a matching local voice on this device to read this language.',
    )
  const parts = speechParts(text)
  if (!parts.length) throw Error('No text to read.')
  const controller = new AbortController()
  const { signal } = controller
  let context: AudioContext | undefined
  let paused = false
  let resume: (() => void) | undefined
  const cancel = () => {
    controller.abort()
    resume?.()
    if (neural) void context?.close().catch(() => {})
    else if (reader) reader.stop()
    else globalThis.speechSynthesis?.cancel()
    if (currentCancel === cancel) {
      currentCancel = undefined
      toggle = undefined
      update({})
    }
  }
  currentCancel = cancel
  toggle = () => {
    paused = !paused
    if (neural) {
      if (paused) void context?.suspend().catch(cancel)
      else void context?.resume().catch(cancel)
    } else if (reader) {
      if (paused) reader.stop()
    } else if (paused) speechSynthesis.pause()
    else speechSynthesis.resume()
    if (!paused) resume?.()
    update({ owner, playback: paused ? 'paused' : 'playing' })
  }
  update({ owner, playback: 'loading' })
  const unpaused = async () => {
    if (paused)
      await new Promise<void>((resolve) => {
        resume = resolve
      })
    signal.throwIfAborted()
  }
  window.addEventListener('pagehide', cancel, { once: true })
  try {
    if (neural) {
      context = new AudioContext()
      await context.resume()
      let previous = Promise.resolve()
      for (const part of parts) {
        await unpaused()
        const output = await infer({ type: neural, text: part, speed: options.speed }, signal)
        if (output.type !== 'reading' || !output.samples.length) continue
        const buffer = context.createBuffer(1, output.samples.length, neural === 'piper' ? 16000 : 24000)
        buffer.getChannelData(0).set(output.samples)
        await previous
        await unpaused()
        update({ owner, playback: 'playing' })
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(context.destination)
        previous = new Promise((resolve) => {
          const finish = () => {
            signal.removeEventListener('abort', finish)
            source.disconnect()
            resolve()
          }
          source.onended = finish
          signal.addEventListener('abort', finish, { once: true })
        })
        source.start()
      }
      await previous
    } else if (reader) {
      update({ owner, playback: 'playing' })
      for (const part of parts) {
        do {
          await unpaused()
          signal.throwIfAborted()
        } while (!(await reader.play(part)))
      }
    } else if (voice) {
      update({ owner, playback: 'playing' })
      for (const part of parts) {
        await unpaused()
        await new Promise<void>((resolve, reject) => {
          const utterance = new SpeechSynthesisUtterance(part)
          utterance.voice = voice
          utterance.lang = voice.lang
          utterance.rate = options.speed
          const finish = () => {
            signal.removeEventListener('abort', finish)
            resolve()
          }
          utterance.onend = finish
          utterance.onerror = () => reject(Error('Device speech unavailable'))
          signal.addEventListener('abort', finish, { once: true })
          speechSynthesis.speak(utterance)
        })
      }
    }
  } catch {
    if (!signal.aborted)
      throw Error(
        neural
          ? 'Could not read this answer. Try a device voice or reinstall the voice download.'
          : 'The device voice is unavailable. Check your speech settings.',
      )
  } finally {
    window.removeEventListener('pagehide', cancel)
    if (currentCancel === cancel) cancel()
  }
}
