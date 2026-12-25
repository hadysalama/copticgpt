import { qaFault, startQA } from './qa.ts'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './styles.css'
import { native } from './client.ts'
import { startInstall } from './InstallApp.tsx'

import { Shared } from './Shared.tsx'

function recoverAsset(event: Event) {
  event.preventDefault()
  if (document.getElementById('assetRecovery')) return
  const inUse =
    document.hidden ||
    document.querySelector('.conversation, .recent .icon, dialog[open], .offlineSetup') ||
    document.querySelector('textarea')?.value
  // A new deployment can remove a lazy chunk while this page is open. Retry an
  // idle page once, but never discard an active chat, draft or settings dialog.
  if (!inUse && navigator.onLine) {
    try {
      const key = 'coptic.assetRetry'
      if (Date.now() - Number(sessionStorage.getItem(key)) > 60_000) {
        sessionStorage.setItem(key, String(Date.now()))
        location.reload()
        return
      }
    } catch {
      // With storage disabled use the manual action below to avoid a reload loop.
    }
  }
  const notice = document.createElement('div')
  notice.id = 'assetRecovery'
  notice.className = 'toast'
  notice.style.width = 'min(94vw, 34rem)'
  notice.setAttribute('role', 'alert')
  const text = document.createElement('span')
  text.textContent = navigator.onLine
    ? 'A file could not load. Save any work before reloading.'
    : 'Reconnect to load this file. Save any work before reloading.'
  const retry = document.createElement('button')
  retry.textContent = 'Reload'
  retry.onclick = () => location.reload()
  const dismiss = document.createElement('button')
  dismiss.textContent = 'Dismiss'
  dismiss.onclick = () => notice.remove()
  notice.append(text, retry, dismiss)
  document.body.append(notice)
}

if (!native) startQA()
else if (import.meta.env.VITE_API_ORIGIN) startQA(import.meta.env.VITE_API_ORIGIN)
startInstall()
if (import.meta.env.PROD && !native) {
  window.addEventListener('vite:preloadError', recoverAsset)
}
const root = createRoot(document.getElementById('root')!, {
  onRecoverableError: (error) => qaFault('render_recovery', error),
  onCaughtError: (error) => qaFault('render_error', error),
  onUncaughtError: (error) => {
    qaFault('render_error', error)
    const container = document.getElementById('root')!
    const box = document.createElement('main')
    const message = document.createElement('p')
    message.textContent = 'Something went wrong while opening this page.'
    const button = document.createElement('button')
    button.className = 'primary'
    button.textContent = 'Reload CopticGPT'
    button.onclick = () => location.reload()
    box.append(message, button)
    container.replaceChildren(box)
  },
})
function showPage() {
  const hash = location.hash
  root.render(hash.startsWith('#share/') ? <Shared key={hash} hash={hash} /> : <App />)
}
showPage()
window.addEventListener('hashchange', showPage)
