import { useEffect, useId, useRef, useState } from 'react'
import { Check, Download, LoaderCircle, Mic, Pause, Play, Square, Trash2, Volume2, X } from 'lucide-react'
import { downloadSize, type Lang, type Pack } from './voiceCore.ts'
import { hasDeviceSpeech, speechLanguages } from './mobileSpeech.ts'
import { bundledRuntime } from './modelAssets.ts'
import {
  cancelAudio,
  cancelOwnedAudio,
  localVoices,
  releaseAudio,
  speak,
  startCapture,
  stopCapture,
  toggleReading,
  useAudioState,
} from './voiceAudio.ts'
import {
  cancelVoiceDownload,
  clearSpeech,
  installSpeech,
  setSpeechPreferences,
  useVoiceStatus,
} from './voiceStorage.ts'
import './voice.css'

export { useDictating } from './voiceAudio.ts'

function InstallVoice({ pack }: { pack: Pack }) {
  const status = useVoiceStatus()
  const active = status.download === pack
  const name = pack === 'reading' ? 'Kokoro' : pack === 'piper' ? 'Piper' : 'Whisper'
  if (status[pack])
    return (
      <span className="voiceInstalled">
        <Check aria-hidden />
        {name} · Ready offline
      </span>
    )
  if (active)
    return (
      <div className="voiceProgress">
        <progress aria-label={name + ' download'} value={status.progress} max="1" />
        <span>{Math.floor(100 * status.progress)}%</span>
        <button
          type="button"
          aria-label={'Cancel ' + name + ' download'}
          className="icon"
          onClick={cancelVoiceDownload}
        >
          <X />
        </button>
      </div>
    )
  return (
    <button
      type="button"
      className="row voiceInstall"
      aria-label={'Download ' + name}
      disabled={!!status.download}
      onClick={() => void installSpeech(pack)}
    >
      <Download aria-hidden />
      Download {name} ·{' '}
      {Math.ceil(
        downloadSize(
          pack,
          status.reading || status.dictation || status.piper,
          status.reading || status.piper,
        ) / 1e6,
      )}
       MB
    </button>
  )
}

export function VoiceSettings() {
  const status = useVoiceStatus()
  const [voices, setVoices] = useState<string[]>([])
  useEffect(() => {
    if (hasDeviceSpeech) {
      let open = true
      void speechLanguages().then((languages) => {
        if (open) setVoices(languages)
      })
      return () => {
        open = false
      }
    }
    const update = () => setVoices(localVoices().map((v) => v.lang.toLowerCase().split(/[-_]/)[0]))
    update()
    window.speechSynthesis?.addEventListener?.('voiceschanged', update)
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', update)
  }, [])
  return (
    <section className="voiceSettings" aria-label="Voice on this device">
      <p>
        Dictate a draft or listen to an answer. Audio stays on this device. You can edit each transcript
        before sending.
      </p>
      <div className="voicePanel">
        <strong>
          <Mic aria-hidden />
          Dictation
        </strong>
        <p>
          Whisper Tiny supports multiple languages. Double-check Arabic words and names. Tap the microphone,
          speak for up to 90 seconds, then tap Done.
        </p>
        <InstallVoice pack="dictation" />
        {status.lastPack === 'dictation' && status.notice && <p role="status">{status.notice}</p>}
        <label>
          Spoken language
          <select
            value={status.language}
            onChange={(e) => setSpeechPreferences({ language: e.target.value as Lang })}
          >
            <option value="auto">Detect automatically</option>
            <option value="en">English</option>
            <option value="ar">Arabic · العربية</option>
          </select>
        </label>
      </div>
      <div className="voicePanel">
        <strong>
          <Volume2 aria-hidden />
          Read aloud
        </strong>
        <p>
          Tap the speaker below an answer. A device voice starts quickly. For offline English, choose Piper
          for speed or Kokoro for a more natural voice.
        </p>
        <InstallVoice pack="piper" />
        <InstallVoice pack="reading" />
        {status.lastPack && status.lastPack !== 'dictation' && status.notice && (
          <p role="status">{status.notice}</p>
        )}
        {(status.reading || status.piper) && (
          <label>
            English voice
            <select
              value={status.preferred}
              onChange={(e) => setSpeechPreferences({ preferred: e.target.value as typeof status.preferred })}
            >
              {status.piper && <option value="piper">Piper · Kathleen</option>}
              {status.reading && <option value="kokoro">Kokoro · Heart</option>}
              {voices.includes('en') && <option value="device">Device voice</option>}
            </select>
          </label>
        )}
        <label>
          Playback speed
          <select
            value={status.speed}
            onChange={(e) => setSpeechPreferences({ speed: Number(e.target.value) })}
          >
            {[0.85, 1, 1.15, 1.3].map((rate) => (
              <option key={rate} value={rate}>
                {rate}×
              </option>
            ))}
          </select>
        </label>
        <p>
          {voices.includes('ar')
            ? 'Arabic voice available on this device.'
            : hasDeviceSpeech || globalThis.speechSynthesis
              ? 'To hear Arabic, install an offline Arabic voice in your device settings.'
              : 'This browser does not support device voices. Piper and Kokoro read English only.'}
        </p>
      </div>
      {!status.lastPack && status.notice && <p role="status">{status.notice}</p>}
      <p>
        {!bundledRuntime && 'The first download includes a shared speech engine. '}Keep this window open
        during setup. Record in a quiet place and check Bible references.
      </p>
      {status.hasFiles && (
        <button
          type="button"
          className="row danger"
          disabled={!!status.download}
          onClick={() => {
            releaseAudio()
            void clearSpeech()
          }}
        >
          <Trash2 />
          Remove downloaded voices and dictation
        </button>
      )}
    </section>
  )
}

export function Dictate({
  busy,
  onSetup,
  onTranscript,
}: {
  busy: boolean
  onSetup: () => void
  onTranscript: (text: string) => void
}) {
  const status = useVoiceStatus()
  const { recording } = useAudioState()
  const [issue, report] = useState('')
  const [time, setTime] = useState(0)
  const result = useRef(onTranscript)
  result.current = onTranscript
  const id = useId()
  useEffect(() => () => cancelOwnedAudio(id), [id])
  useEffect(() => {
    if (recording !== 'recording') return
    setTime(0)
    const ticker = setInterval(() => setTime((v) => v + 1), 1000)
    return () => clearInterval(ticker)
  }, [recording])
  async function dictate() {
    report('')
    if (!status.dictation) {
      onSetup()
      return
    }
    if (busy || recording) return
    try {
      const words = await startCapture(id)
      if (words) result.current(words)
    } catch (err) {
      report(err instanceof Error ? err.message : 'Voice is unavailable.')
    }
  }
  if (recording)
    return (
      <div className="voiceCapture" role="group" aria-label="Dictation">
        <button type="button" className="icon" onClick={cancelAudio} aria-label="Cancel dictation">
          <X />
        </button>
        <span role="status">
          {recording === 'recording'
            ? 'Listening'
            : recording === 'permission'
              ? 'Waiting for microphone…'
              : 'Transcribing…'}
        </span>
        {recording === 'recording' && (
          <>
            <time>
              {Math.floor(time / 60)}:{String(time % 60).padStart(2, '0')}
            </time>
            <button type="button" className="voiceFinish" aria-label="Finish dictation" onClick={stopCapture}>
              <Square aria-hidden /> Done
            </button>
          </>
        )}
      </div>
    )
  return (
    <>
      <button
        type="button"
        className="icon voiceDictate"
        disabled={busy}
        onClick={() => void dictate()}
        aria-label={status.dictation ? 'Dictate a question' : 'Set up dictation'}
        title={status.dictation ? 'Dictate a question' : 'Set up dictation'}
      >
        <Mic aria-hidden />
      </button>
      {issue && (
        <div className="voiceFeedback" role="alert">
          {issue}
          <button
            type="button"
            className="icon"
            onClick={() => report('')}
            aria-label="Dismiss dictation message"
          >
            <X />
          </button>
        </div>
      )}
    </>
  )
}

export function ReadAloud({
  text,
  language,
  onSetup,
}: {
  text: string
  language?: string
  onSetup?: () => void
}) {
  const id = useId()
  const audio = useAudioState()
  const playing = audio.owner === id
  const [error, setError] = useState('')
  useEffect(() => () => cancelOwnedAudio(id), [id])
  async function play() {
    setError('')
    try {
      await speak(id, text, language)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the answer.')
    }
  }
  const paused = audio.playback === 'paused'
  const starting = audio.playback === 'loading'
  const title = playing
    ? paused
      ? 'Resume reading'
      : starting
        ? 'Preparing speech'
        : 'Pause reading'
    : 'Read aloud'
  return (
    <>
      <button
        type="button"
        disabled={!!audio.recording || (playing && starting)}
        className="icon"
        aria-label={title}
        title={title}
        onClick={() => (playing ? toggleReading() : void play())}
      >
        {!playing ? (
          <Volume2 />
        ) : starting ? (
          <LoaderCircle className="voiceSpinner" />
        ) : paused ? (
          <Play />
        ) : (
          <Pause />
        )}
      </button>
      {playing && (
        <button
          type="button"
          className="icon"
          aria-label="Stop reading"
          title="Stop reading"
          onClick={cancelAudio}
        >
          <Square />
        </button>
      )}
      {error && (
        <div className="voiceFeedback" role="status">
          {error}
          {onSetup && (
            <button
              type="button"
              className="offlineAction"
              onClick={() => {
                setError('')
                onSetup()
              }}
            >
              Voice
            </button>
          )}
          <button
            type="button"
            className="icon"
            aria-label="Dismiss speech message"
            onClick={() => setError('')}
          >
            <X />
          </button>
        </div>
      )}
    </>
  )
}
