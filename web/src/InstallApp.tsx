import { useState, useSyncExternalStore } from 'react'
import { Check, ChevronDown, Download, Monitor, RefreshCw, Share, WifiOff } from 'lucide-react'
import { native } from './client.ts'
import './install.css'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
type Platform = 'iOS' | 'Android' | 'Desktop'
type AppState = {
  installed: boolean
  prompt?: InstallPrompt
  online: boolean
  offline: 'checking' | 'ready' | 'unavailable'
  checking: boolean
  updated: boolean
  updateMessage: string
}

const displayMode = window.matchMedia('(display-mode: standalone)')
const ios =
  /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
const device: Platform = ios ? 'iOS' : /Android/i.test(navigator.userAgent) ? 'Android' : 'Desktop'
const installed = () =>
  displayMode.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
let state: AppState = {
  installed: installed(),
  online: navigator.onLine,
  offline: 'checking',
  checking: false,
  updated: false,
  updateMessage: '',
}
const listeners = new Set<() => void>()
function subscribe(callback: () => void) {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}
function update(next: Partial<AppState>) {
  state = { ...state, ...next }
  listeners.forEach((listener) => listener())
}
const getSnapshot = () => state
let registration: ServiceWorkerRegistration | undefined
let lastCheck = 0

function readShell(worker: ServiceWorker) {
  const channel = new MessageChannel()
  const close = () => channel.port1.close()
  const timeout = setTimeout(() => {
    close()
    if (registration?.active === worker) update({ offline: 'unavailable' })
  }, 6000)
  channel.port1.onmessage = ({ data }) => {
    clearTimeout(timeout)
    close()
    if (registration?.active !== worker) return
    const current = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src
    const changed = !!current && data?.entry && data.entry !== new URL(current).pathname
    update({
      offline: data?.ready === true ? 'ready' : 'unavailable',
      updated: Boolean(changed && !registration.installing && !registration.waiting),
    })
  }
  try {
    worker.postMessage('COPTIC_SHELL_STATUS', [channel.port2])
  } catch {
    clearTimeout(timeout)
    close()
    update({ offline: 'unavailable' })
  }
}

function observeInstall(reg: ServiceWorkerRegistration) {
  const worker = reg.installing ?? reg.waiting
  if (!worker) return
  worker.addEventListener('statechange', () => {
    if (worker.state === 'activated') {
      readShell(worker)
      update({ checking: false, updateMessage: '' })
    }
    if (worker.state === 'redundant' && !reg.installing) {
      if (reg.active) readShell(reg.active)
      else update({ offline: 'unavailable' })
      update({ checking: false, updateMessage: 'Update incomplete. Try again when connected.' })
    }
  })
}

async function checkUpdates(manual = false) {
  if (!registration || !navigator.onLine || state.checking) return
  if (!manual && Date.now() - lastCheck < 5 * 60_000) return
  lastCheck = Date.now()
  update({ checking: true, updateMessage: '' })
  try {
    await registration.update()
    if (!registration.installing && !registration.waiting) {
      if (registration.active) readShell(registration.active)
      update({ checking: false, updateMessage: manual ? 'Checked for updates.' : '' })
    }
  } catch {
    update({ checking: false, updateMessage: manual ? 'Could not check for updates. Try again later.' : '' })
  }
}

// Capture install events at startup. Opening Settings later must not miss the browser's one-use prompt.
export function startInstall() {
  if (native) return
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    update({ prompt: event as InstallPrompt })
  })
  window.addEventListener('appinstalled', () => update({ installed: true, prompt: undefined }))
  displayMode.addEventListener('change', () => update({ installed: installed() }))
  window.addEventListener('offline', () => update({ online: false }))
  window.addEventListener('online', () => {
    update({ online: true })
    void checkUpdates()
  })
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    update({ offline: 'unavailable' })
    return
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (registration?.active) readShell(registration.active)
  })
  navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      lastCheck = Date.now()
      registration = reg
      reg.addEventListener('updatefound', () => observeInstall(reg))
      observeInstall(reg)
      if (reg.active) readShell(reg.active)
      else if (!reg.installing && !reg.waiting) update({ offline: 'unavailable' })
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) void checkUpdates()
      })
    })
    .catch(() => update({ offline: 'unavailable' }))
}

function InstallSteps() {
  const [platform, setPlatform] = useState<Platform>(device)
  return (
    <>
      <div className="installTabs" role="group" aria-label="Installation device">
        {(['iOS', 'Android', 'Desktop'] as const).map((name) => (
          <button key={name} type="button" aria-pressed={platform === name} onClick={() => setPlatform(name)}>
            {name}
          </button>
        ))}
      </div>
      {platform === 'iOS' ? (
        <ol aria-label="iPhone and iPad installation">
          <li>
            Open CopticGPT in <strong>Safari</strong> on your iPhone or iPad.
          </li>
          <li>
            Tap <Share aria-hidden="true" /> <strong>Share</strong> in the toolbar or page menu.
          </li>
          <li>
            Choose <strong>Add to Home Screen</strong>. Check <strong>Edit Actions</strong> if it’s hidden.
          </li>
          <li>
            Enable <strong>Open as Web App</strong> if offered, then tap <strong>Add</strong>.
          </li>
          <li>
            Open the Home Screen app online before saving chats or downloading the model. Safari and the
            installed app have separate storage.
          </li>
        </ol>
      ) : platform === 'Android' ? (
        <ol aria-label="Android installation">
          <li>
            Open CopticGPT in <strong>Chrome</strong>.
          </li>
          <li>
            Open the three-dot menu and select <strong>Install app</strong> or{' '}
            <strong>Add to Home screen</strong>.
          </li>
          <li>
            Confirm with <strong>Install</strong> or <strong>Add</strong>.
          </li>
        </ol>
      ) : (
        <ol aria-label="Desktop installation">
          <li>
            Open CopticGPT in <strong>Chrome</strong> or <strong>Edge</strong>.
          </li>
          <li>Choose the install icon in the address bar or open the browser’s app menu.</li>
          <li>
            Choose <strong>Install</strong>. In Safari on Mac, use <strong>File</strong> then{' '}
            <strong>Add to Dock</strong> if available.
          </li>
        </ol>
      )}
    </>
  )
}

export function InstallApp() {
  const app = useSyncExternalStore(subscribe, getSnapshot)
  const [steps, showSteps] = useState(false)
  const [message, setMessage] = useState('')
  if (native) return null
  async function install() {
    const prompt = app.prompt
    if (!prompt) {
      showSteps(!steps)
      return
    }
    update({ prompt: undefined })
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === 'accepted') setMessage('Installation requested.')
      else showSteps(true)
    } catch {
      showSteps(true)
    }
  }
  return (
    <section className="installApp" aria-label="App installation">
      <div className="installHeading">
        <img src="/apple-touch-icon.png" width="46" height="46" alt="" />
        <div>
          <strong>CopticGPT</strong>
          <span>{app.installed ? 'Installed web app' : 'Add to your device'}</span>
        </div>
        {app.installed && <Check aria-label="Installed" />}
      </div>
      {!app.installed && (
        <>
          <button
            type="button"
            className="primary"
            onClick={install}
            aria-expanded={!app.prompt ? steps : undefined}
          >
            <Download aria-hidden="true" /> Install CopticGPT
          </button>
          {app.prompt && (
            <button
              type="button"
              className="installAction"
              aria-expanded={steps}
              onClick={() => showSteps(!steps)}
            >
              <Monitor aria-hidden="true" /> Installation steps <ChevronDown aria-hidden="true" />
            </button>
          )}
          {steps && <InstallSteps />}
          {message && <div role="status">{message}</div>}
        </>
      )}
      <div className="installReadiness">
        <div role="status">
          {app.offline === 'ready' ? (
            <Check aria-hidden="true" />
          ) : app.online ? (
            <RefreshCw aria-hidden="true" />
          ) : (
            <WifiOff aria-hidden="true" />
          )}
          {app.offline === 'ready'
            ? 'Study guides ready offline'
            : app.offline === 'checking'
              ? 'Preparing offline access…'
              : 'Offline access unconfirmed'}
        </div>
        <p>
          {!app.online && 'You’re offline. '}
          {app.offline === 'ready'
            ? 'Offline AI needs a separate model download.'
            : 'Open the app while connected and allow site storage to save the study guides.'}
        </p>
        {app.updated ? (
          <>
            <p>A new version is ready. Save your work before reloading.</p>
            <button className="installAction" type="button" onClick={() => location.reload()}>
              <RefreshCw />
              Reload updated app
            </button>
          </>
        ) : (
          registration &&
          app.online && (
            <>
              <button
                className="installAction"
                type="button"
                disabled={app.checking}
                onClick={() => void checkUpdates(true)}
              >
                <RefreshCw aria-hidden="true" />
                {app.checking ? 'Checking…' : 'Check for updates'}
              </button>
              {app.updateMessage && <p role="status">{app.updateMessage}</p>}
            </>
          )
        )}
      </div>
    </section>
  )
}
