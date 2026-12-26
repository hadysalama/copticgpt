import { qa, qaMode, draftEdit, resetDraft } from './qa.ts'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { App as MobileApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import {
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Flag,
  Globe,
  LibraryBig,
  FileText,
  Link2,
  Menu,
  MessageCircle,
  Moon,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Mic,
  Smartphone,
  Share2,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import {
  calendar,
  diagnosticsNotice,
  localDate,
  modes,
  native,
  request,
  share,
  shareURL,
  type Mode,
  type Status,
} from './client.ts'
import { ReasoningPicker } from './ReasoningPicker.tsx'
import { changeEffort, resolveEffort } from './modelPreferences.ts'
import { DevReasoners } from './DevReasoners.tsx'
import { CompanionGuide } from './CompanionGuide.tsx'
import { OfflineGuide } from './OfflineGuide.tsx'
import { VoiceSettings, Dictate, ReadAloud, useDictating } from './voice.tsx'
import { releaseAudio } from './voiceAudio.ts'
import { OfflineCalendar } from './OfflineCalendar.tsx'
import { GuidePassage, OfflineScripture } from './OfflineScripture.tsx'
import { BooksSection, PrivateLibrary, RelatedBookPages } from './PrivateLibrary.tsx'
import { listenForLibrary, releaseOffer, type LibraryOffer } from './mobileFiles.ts'
import { privateRequest, searchBooks, bookTurn } from './privateBooks.ts'
import { releaseSemantic } from './semantic.ts'
import { studyRequest } from './offlineStudy.ts'
import { OfflineModel } from './OfflineModel.tsx'
import { completeWithProvider, type Prepared, useProvider, resetProvider } from './provider.ts'
import { InstallApp } from './InstallApp.tsx'
import { ProviderSettings } from './ProviderSettings.tsx'
import { runOffline, useOffline, matchingOfflineGuide } from './offline.ts'
import { guides, localAnswer, reflections, safetyAnswer, type Guide, type Turn } from './library.ts'
import {
  AnswerSources,
  ChooseMode,
  CreateDocument,
  Dialog,
  LibraryPanel,
  modeIcons,
  Reflection,
  RequestReference,
  ResearchProgress,
  symbols,
} from './panels.tsx'

const replyLanguages = (() => {
  if (typeof Intl.DisplayNames === 'undefined') return []
  const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' })
  const options: string[][] = []
  for (const a of 'abcdefghijklmnopqrstuvwxyz')
    for (const b of 'abcdefghijklmnopqrstuvwxyz') {
      const code = a + b
      const name = names.of(code)
      if (name && code !== 'en') options.push([code, name])
    }
  options.push(['cop', 'Coptic'])
  return options.sort((a, b) => a[1].localeCompare(b[1], 'en'))
})()
const newId = () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
const sameTurn = (a: Turn, b: Turn) =>
  a.question === b.question &&
  a.answer === b.answer &&
  a.sources.length === b.sources.length &&
  a.sources.every((source, i) => source === b.sources[i] && a.links?.[i] === b.links?.[i])
type Chat = { id: string; turns: Turn[] }
const companionTitle = 'How to use CopticGPT inside ChatGPT & Claude'
const EarlyWritings = lazy(async () => ({ default: (await import('./EarlyWritings.tsx')).EarlyWritings }))
type Panel =
  | typeof companionTitle
  | 'Study library'
  | 'Early Church writings'
  | 'Search chats'
  | 'Saved answers'
  | 'Settings'
  | 'Voice'
  | 'About & privacy'
  | 'Today'
  | 'Choose a mode'
  | 'Offline guide & tools'
  | 'My offline books'
  | 'Offline models'
  | 'Share answer'
  | 'Report an answer'
  | 'Clear data'
  | null
function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('coptic.' + key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}
function useStored<T>(key: string, fallback: T) {
  const [value, set] = useState<T>(() => read(key, fallback))
  useEffect(() => {
    try {
      localStorage.setItem('coptic.' + key, JSON.stringify(value))
    } catch {
      console.warn('Device storage unavailable')
    }
  }, [key, value])
  return [value, set] as const
}

export default function App() {
  const [keep, setKeep] = useState(() => read('history', true))
  const [chats, setChats] = useState<Chat[]>(() => (keep ? read('chats', []) : []))
  const [cleared, setCleared] = useState(() => read('cleared', ''))
  const [includeHistory, setIncludeHistory] = useState(false)
  const [saved, setSaved] = useState<Turn[]>(() => read('saved', []))
  const [replyLanguage, setReplyLanguage] = useStored('language', '')
  const [dark, setDark] = useStored('dark', false)
  const [large, setLarge] = useStored('large', false)
  const [mobile, setMobile] = useState(false)
  const openMenu = useRef<HTMLButtonElement>(null)
  const closeMenu = useRef<HTMLButtonElement>(null)
  const restoreMenuFocus = useRef(false)
  const [collapsed, collapse] = useState(false)
  const [panel, setPanel] = useState<Panel>(null)
  const [bookRef, setBookRef] = useState('')
  const [current, setCurrent] = useState('')
  const [draft, setDraft] = useState('')
  const [query, setQuery] = useState('')
  const [round, setRound] = useState(0)
  const [chosen, setMode] = useState<Mode>()
  const [includeWeb, setWeb] = useState(false)
  const offline = useOffline()
  const dictating = useDictating()
  const [offlineChoice, chooseOffline] = useState<string>()
  const provider = useProvider()
  const [serverStatus, setStatus] = useState<Status>({ model: null, index: 'guides', books: 0 })
  const [connection, setConnection] = useState<'connecting' | 'ready' | 'unavailable'>(
    navigator.onLine ? 'connecting' : 'unavailable',
  )
  const [attempt, retry] = useState(0)
  const checkedAt = useRef<number | undefined>(undefined)
  const status = provider ? { ...serverStatus, model: 'custom', models: undefined } : serverStatus
  const [preference, setPreference] = useStored('free-model', '')
  // Keep the initial route for this session, even if a catalog refresh
  // recommends another model. Switching an explicit preference requires a click.
  const [initialModel, setInitialModel] = useState<string>()
  const model = provider ? 'custom' : preference || initialModel || status.model
  const selected = status.models?.find((m) => m.id === model)
  const missingModel = !provider && !!model && !selected && (!!status.models || model !== status.model)
  const [restricted, setRestricted] = useStored('restricted', false)
  const dev = serverStatus.stage === 'dev'
  const [sharing, setSharing] = useState<Turn>()
  const [shareLink, setShareLink] = useState('')
  const [report, setReport] = useState('')
  const [busy, setBusy] = useState('')
  const [levels, setLevels] = useStored<Record<string, string>>('reasoning-levels', {})
  const reasoningSettings = {
    values: levels,
    busy: !!busy || connection !== 'ready',
    change: (id: string, value: string) => setLevels((old) => changeEffort(serverStatus, old, id, value)),
  }
  const menu = provider?.paid ? serverStatus.paidMenus?.[provider.paid.id] : selected?.menu
  const levelId = provider?.paid?.id ?? selected?.id
  const { reasoning, missingEffort } = resolveEffort(menu, levelId ? levels[levelId] : undefined)
  const reviewModel = missingModel || missingEffort || (!!provider?.paid && !menu)
  useEffect(() => {
    if (provider?.paid && !dev) resetProvider()
  }, [provider?.id, dev])

  const [progress, setProgress] = useState<string[] | null>(null)
  const [evidence, setEvidence] = useState<Turn>()
  const [readingNow, setReadingNow] = useState<Turn>()
  const [notice, notify] = useState('')
  const [incoming, setIncoming] = useState<LibraryOffer>()
  useEffect(() => listenForLibrary(setIncoming, notify), [])
  useEffect(() => {
    if (incoming && !panel && !busy && !dictating) {
      setBookRef('')
      open('My offline books')
    }
  }, [incoming, panel, busy, dictating])
  function decideLibrary(accepted: boolean) {
    if (incoming && !accepted) void releaseOffer(incoming)
    setIncoming(undefined)
  }
  const [error, setError] = useState('')
  const [date, setDate] = useState(new Date())
  const [preview, setPreview] = useState<Turn>()
  const abort = useRef<AbortController | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const chat = chats.find((c) => c.id === current)
  const turns = chat?.turns ?? []
  const home = !turns.length && !busy
  useEffect(() => {
    setIncludeHistory(false)
    setWeb(false)
  }, [provider?.id])
  const reflection = reflections[date.getDay()]
  const { civil, coptic } = calendar(date)
  // A slow status response should not turn an early keystroke into a choice
  // to run a local model. Explicit offline mode and offline drafts stay local.
  const mode = chosen ?? (status.model || connection === 'connecting' ? 'agent' : 'offline')
  const ModeIcon = modeIcons[mode]
  const local = mode === 'offline'
  const waiting = !local && connection === 'connecting'
  const onlineUnavailable = !local && (!model || reviewModel || connection !== 'ready')
  const web = !local && includeWeb && (!!provider || !restricted)
  const setupNeeded = local && offline.state !== 'ready' && !busy
  const destination =
    (provider ? 'custom/' + provider.id : model) + '/' + status.index + (web ? '/agent-web' : '/agent')

  useEffect(() => {
    qaMode(local)
  }, [local])
  function reconnect() {
    qa('reconnect')
    setConnection('connecting')
    retry((v) => v + 1)
  }
  useEffect(() => {
    let stopped = false
    let controller: AbortController
    let retryTimer: ReturnType<typeof setTimeout>
    async function check(again: boolean) {
      controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 8000)
      try {
        const result = await request<Status>('status', undefined, controller.signal)
        if (!result.index) throw new Error('Missing library status')
        if (!stopped) {
          qa('ready')
          checkedAt.current = Date.now()
          if (result.model) setInitialModel((old) => old ?? result.model ?? undefined)
          setStatus(result)
          setConnection('ready')
        }
      } catch {
        if (stopped) return
        if (again && navigator.onLine) retryTimer = setTimeout(() => void check(false), 750)
        else {
          qa('connect_failed')
          setConnection('unavailable')
        }
      } finally {
        clearTimeout(timer)
      }
    }
    if (navigator.onLine) void check(true)
    else setConnection('unavailable')
    return () => {
      stopped = true
      clearTimeout(retryTimer)
      controller?.abort()
    }
  }, [attempt])
  useEffect(() => {
    if (local || busy || connection !== 'ready') return
    function refreshModels() {
      if (document.hidden || !navigator.onLine || checkedAt.current === undefined) return
      // Match Epignosis's five-minute catalog cache. Coalesce a native resume,
      // pageshow and visibility change into a single status check.
      const age = Date.now() - checkedAt.current
      if (age >= 0 && age < 300_000) return
      checkedAt.current = undefined
      setConnection('connecting')
      retry((n) => n + 1)
    }
    // Returning to the chat from offline mode can also leave a stale card.
    if (panel === 'Settings' || panel === null) refreshModels()
    document.addEventListener('visibilitychange', refreshModels)
    window.addEventListener('pageshow', refreshModels)
    window.addEventListener('focus', refreshModels)
    const listener = native ? MobileApp.addListener('resume', refreshModels) : undefined
    return () => {
      document.removeEventListener('visibilitychange', refreshModels)
      window.removeEventListener('pageshow', refreshModels)
      window.removeEventListener('focus', refreshModels)
      void listener?.then((handle) => handle.remove()).catch(() => {})
    }
  }, [local, busy, connection, panel])
  useEffect(() => {
    window.addEventListener('online', reconnect)
    const timer = setInterval(() => setDate(new Date()), 60000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', reconnect)
      abort.current?.abort()
      abort.current = null
    }
  }, [])
  useEffect(() => {
    function disconnected() {
      setConnection('unavailable')
      // Retire any in-flight status check, including its scheduled retry.
      retry((n) => n + 1)
      if (local) return
      setMode('offline')
      setIncludeHistory(false)
      setWeb(false)
      if (busy && progress) {
        cancel()
        setDraft(busy)
        if (readingNow) add({ ...readingNow, workflow: mode, requestId: evidence?.requestId })
        else if (evidence?.sources.length)
          add({ ...evidence, answer: 'Connection lost. Here are the sources found so far.' })
        else setEvidence(evidence)
      }
      setError('Connection lost. You can continue offline or choose an online mode after reconnecting.')
    }
    window.addEventListener('offline', disconnected)
    return () => window.removeEventListener('offline', disconnected)
  }, [local, busy, progress, evidence, readingNow, mode])
  // Persist only local actions. Echoing storage events back into storage can
  // restore cleared history or write another tab's private session to disk.
  function store(key: string, value?: unknown) {
    try {
      if (value === undefined) localStorage.removeItem('coptic.' + key)
      else localStorage.setItem('coptic.' + key, JSON.stringify(value))
    } catch {
      notify('Could not save history on this device.')
    }
  }
  function changeHistory(enabled: boolean) {
    setKeep(enabled)
    store('history', enabled)
    store('chats', enabled ? chats : undefined)
  }
  useEffect(() => {
    function sync(event: StorageEvent) {
      const key = event.key
      if (key === 'coptic.saved' || !key) setSaved(read('saved', []))
      if (key === 'coptic.cleared' || !key) {
        setCleared(read('cleared', ''))
        if (!keep) return
        cancel()
        setCurrent('')
        setIncludeHistory(false)
        setChats(read('chats', []))
        close()
      }
      if (key === 'coptic.history' && !read('history', true)) setKeep(false)
      if (key === 'coptic.chats' && keep && read('history', true)) {
        const next = read<Chat[]>('chats', [])
        if (current && !next.some((c) => c.id === current)) {
          cancel()
          setCurrent('')
        }
        setChats(next)
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [keep, current, panel, incoming])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.documentElement.classList.toggle('large', large)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0a1931' : '#fffcf5')
  }, [dark, large])
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(''), 3200)
      return () => clearTimeout(t)
    }
  }, [notice])
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [busy, current, turns.length])
  useLayoutEffect(() => {
    const box = input.current
    if (box && !CSS.supports('field-sizing: content')) {
      const position = box.scrollTop
      box.style.height = 'auto'
      box.style.height = Math.min(145, box.scrollHeight) + 'px'
      box.scrollTop = box.selectionEnd === box.value.length ? box.scrollHeight : position
    }
  }, [draft, home])
  useEffect(() => {
    if (!native) return
    // iOS reports appStateChange for permission prompts too. Stop only
    // when the app actually goes into the background on each platform.
    const listener =
      Capacitor.getPlatform() === 'ios'
        ? MobileApp.addListener('pause', releaseAudio)
        : MobileApp.addListener('appStateChange', ({ isActive }) => {
            if (!isActive) releaseAudio()
          })
    return () => {
      void listener.then((handle) => handle.remove()).catch(() => {})
      releaseAudio()
    }
  }, [])
  useLayoutEffect(() => {
    if (!mobile) {
      if (restoreMenuFocus.current) openMenu.current?.focus({ preventScroll: true })
      restoreMenuFocus.current = false
      return
    }
    restoreMenuFocus.current = true
    closeMenu.current?.focus()
    // Resizing out of the drawer layout must also release the main page.
    const resized = () => {
      if (!openMenu.current?.getClientRects().length) setMobile(false)
    }
    window.addEventListener('resize', resized)
    return () => window.removeEventListener('resize', resized)
  }, [mobile])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        open('Search chats')
      }
      if (e.key === 'Escape' && !panel) setMobile(false)
    }
    document.addEventListener('keydown', key)
    const back =
      Capacitor.getPlatform() === 'android'
        ? MobileApp.addListener('backButton', () => {
            if (panel) close()
            else if (mobile) setMobile(false)
            else if (!home) go('')
            else void MobileApp.minimizeApp()
          })
        : null
    return () => {
      document.removeEventListener('keydown', key)
      void back?.then((h) => h.remove())
    }
  }, [panel, mobile, home, incoming])
  function close() {
    if (panel === 'My offline books' && incoming) decideLibrary(false)
    setPanel(null)
    setSharing(undefined)
    setShareLink('')
    setPreview(undefined)
  }
  function open(value: Panel) {
    if (value)
      qa(
        (
          {
            'Study library': 'library',
            'Early Church writings': 'library',
            'Search chats': 'chats',
            'Saved answers': 'saved',
            Settings: 'settings',
            Voice: 'voice',
            [companionTitle]: 'companions',
            'About & privacy': 'about',
            Today: 'today',
            'Choose a mode': 'mode_picker',
            'Offline guide & tools': 'offline_guide',
            'My offline books': 'offline_guide',
            'Offline models': 'offline_models',
            'Share answer': 'share',
            'Report an answer': 'report',
            'Clear data': 'clear',
          } as const
        )[value],
      )
    setMobile(false)
    setQuery('')
    setPanel(value)
  }
  function cancel() {
    abort.current?.abort()
    abort.current = null
    setBusy('')
    setProgress(null)
    setEvidence(undefined)
    setReadingNow(undefined)
  }
  function keepReading() {
    if (!readingNow || !busy || readingNow.question !== busy || !abort.current || mode === 'offline') return
    qa('stop', mode)
    cancel()
    setDraft('')
    add({ ...readingNow, workflow: mode, requestId: evidence?.requestId })
    qa('guide', mode)
  }
  function go(id: string) {
    releaseAudio()
    resetDraft()
    qa(id ? 'open_chat' : 'new_chat')
    cancel()
    setWeb(false)
    if (id && chats.find((c) => c.id === id)?.turns.at(-1)?.kind === 'Offline') setMode('offline')
    setCurrent(id)
    setDraft('')
    setError('')
    setMobile(false)
    close()
  }
  function add(turn: Turn, previous = chat) {
    // Even before a queued storage event runs, a response from an earlier
    // session cannot put a cleared conversation back on the device.
    if (keep && cleared !== read('cleared', cleared)) return
    const persist = keep && read('history', true)
    const latest = persist ? read('chats', chats) : chats
    const id = previous?.id ?? newId()
    const existing = latest.find((c) => c.id === id)
    if (persist && previous?.turns.length && !existing) return
    const updated = [
      { id, turns: [...(existing?.turns ?? previous?.turns ?? []), turn].slice(-30) },
      ...latest.filter((c) => c.id !== id),
    ].slice(0, 50)
    setChats(updated)
    if (persist) store('chats', updated)
    setCurrent(id)
  }
  function showGuide(g: Guide) {
    go('')
    add(localAnswer(g.question), { id: newId(), turns: [] })
  }
  function showReading(turn: Turn) {
    releaseAudio()
    setMode('offline')
    setWeb(false)
    setError('')
    close()
    setMobile(false)
    add(turn)
  }
  async function ask(text: string) {
    const question = text.trim()
    if (!question || busy || dictating || text.length > 1200) return
    setError('')
    setEvidence(undefined)
    const safety = safetyAnswer(question)
    if (safety) {
      add(safety)
      setDraft('')
      return
    }
    const books = privateRequest(question, local)
    const onDevice = local || !!books
    if (!onDevice && onlineUnavailable) return
    if (books && !local) {
      setMode('offline')
      setWeb(false)
    }
    if (!onDevice && provider?.paid && (!dev || !menu)) {
      setError('Reconnect to check the paid model or switch back to a free model in Settings.')
      return
    }
    const permission = destination + (!provider && restricted ? '/zdr' : '/allow-retention')
    const started = performance.now()
    resetDraft(true)
    if (!onDevice) qa('submit', mode)
    const controller = new AbortController()
    abort.current = controller
    setBusy(question)
    setProgress(onDevice ? null : [])
    setReadingNow(undefined)
    setDraft('')
    // Keep a synchronous snapshot in case the connection drops in the same chunk as an update.
    let partial: Turn = { kind: 'Search', question, answer: '', sources: [] }
    let saved: Turn | undefined
    const found = new Map<string, string | null>()
    const timeout = onDevice ? undefined : setTimeout(() => controller.abort(), 185000)
    try {
      if (onDevice) {
        if (books) {
          const { matches, byMeaning } = await searchBooks(books.term, controller.signal)
          if (controller.signal.aborted) return
          const excerpts = bookTurn(question, matches, byMeaning)
          if (!books.explain || !matches.length || offline.state !== 'ready') {
            add(excerpts)
            return
          }
          // Keep just one inference engine in memory on a phone.
          releaseSemantic()
          try {
            const best = matches[0]
            const result = await runOffline(books.term, [], controller.signal, {
              label: best.source,
              text: best.passage.slice(0, 850),
            })
            if (!controller.signal.aborted)
              add({ ...result, question, kind: 'Offline', links: best.url ? [best.url] : result.links })
          } catch {
            if (!controller.signal.aborted) add(excerpts)
          }
          return
        }
        const study = await studyRequest(question, offline.state === 'ready', controller.signal)
        if (controller.signal.aborted) return
        if (study.turn) {
          add(study.turn)
          return
        }
        if (offline.state !== 'ready') {
          if (matchingOfflineGuide(question)) {
            add({ ...localAnswer(question), kind: 'Offline', model: 'Study guide' })
          } else {
            setDraft(question)
            setError(
              'Try a Bible reference, a prayer hour or the Coptic date. Choose a model for other offline questions.',
            )
          }
          return
        }
        const previous = includeHistory ? turns.filter((t) => t.kind === 'Offline') : []
        releaseSemantic()
        const result = await runOffline(question, previous, controller.signal, study.reading)
        if (!controller.signal.aborted) add({ ...result, kind: 'Offline' })
        return
      }
      const history = (includeHistory ? turns : [])
        .filter((t) => t.kind === 'AI' && t.consent === permission)
        .slice(-2)
        .map((t) => ({ question: t.question, answer: t.answer.slice(0, 1600) }))
      const prepared = await request<Prepared>(
        'ask',
        {
          mode: 'ai',
          workflow: mode,
          question,
          deep: mode === 'deep',
          agent: true,
          web,
          progress: true,
          clientToday: localDate(),
          history: provider ? [] : history,
          replyLanguage,
          model,
          reasoning: provider ? undefined : reasoning,
          consent: provider ? permission.replace('custom/' + provider.id + '/', 'custom/') : permission,
        },
        controller.signal,
        (label) => {
          if (abort.current !== controller || controller.signal.aborted) return
          setProgress((items) => (!items || items.at(-1) === label ? items : [...items.slice(-11), label]))
        },
        (update) => {
          if (abort.current !== controller || controller.signal.aborted) return
          if ('guide' in update) {
            if (!provider && update.guide.question === question && !saved) {
              saved = update.guide
              setReadingNow(saved)
            }
            return
          }
          if ('sources' in update) {
            if (!found.size) qa('sources', mode, started)
            update.sources.forEach((source, i) => {
              found.set(source, update.links?.[i] ?? found.get(source) ?? null)
            })
            partial = { ...partial, sources: [...found.keys()], links: [...found.values()] }
          } else {
            partial = { ...partial, requestId: update.requestId }
          }
          setEvidence(partial)
        },
      )
      if (controller.signal.aborted) throw new Error()
      if (provider && prepared.readings)
        setProgress((items) => [...(items ?? []), 'Asking your selected provider'])
      const reply = provider
        ? await completeWithProvider(
            prepared,
            { consent: permission, history, workflow: mode, replyLanguage, menu, reasoning },
            controller.signal,
          )
        : prepared
      if (controller.signal.aborted) throw new Error()
      setEvidence(undefined)
      qa(
        reply.kind === 'AI'
          ? 'answer'
          : reply.kind === 'Guide'
            ? 'guide'
            : reply.sources.length
              ? 'sources_only'
              : 'no_answer',
        mode,
        started,
      )
      add({
        ...reply,
        workflow: mode,
        replyLanguage: reply.kind === 'AI' ? replyLanguage : undefined,
        requestId: reply.requestId ?? partial.requestId,
      })
    } catch (e) {
      if (abort.current === controller) {
        qa(
          controller.signal.aborted ? 'timeout' : provider ? 'provider_failure' : 'interrupted',
          mode,
          started,
        )
        setDraft(question)
        if (saved && mode !== 'offline') {
          add({ ...saved, workflow: mode, requestId: partial.requestId })
          setEvidence(undefined)
          return
        }
        if (partial.sources.length) {
          const reason = controller.signal.aborted
            ? 'The answer timed out.'
            : provider && e instanceof Error && !/Unexpected|TypeError|JSON/.test(e.message)
              ? e.message
              : 'The answer was interrupted.'
          add({
            ...partial,
            answer: reason + ' You can open the sources found so far or resend your question.',
          })
          setEvidence(undefined)
          return
        }
        setError(
          controller.signal.aborted
            ? 'Request timed out. Try again.'
            : e instanceof Error
              ? e.message
              : 'Could not send. Please try again.',
        )
      }
    } finally {
      clearTimeout(timeout)
      if (abort.current === controller) {
        abort.current = null
        setBusy('')
        setProgress(null)
        setReadingNow(undefined)
      }
    }
  }
  function bookmark(turn: Turn) {
    const latest = read('saved', saved)
    const marked = latest.some((t) => sameTurn(t, turn))
    const updated = marked ? latest.filter((t) => !sameTurn(t, turn)) : [turn, ...latest].slice(0, 100)
    setSaved(updated)
    store('saved', updated)
    notify(marked ? 'Removed from saved' : 'Saved on this device')
  }
  function shareAnswer(turn: Turn) {
    setSharing(turn)
    setShareLink('')
    open('Share answer')
  }
  useEffect(() => {
    if (!sharing) return
    let live = true
    shareURL(sharing)
      .then((link) => {
        if (live) setShareLink(link)
      })
      .catch(() => {
        if (live) notify('Link unavailable. Plain text is still available.')
      })
    return () => {
      live = false
    }
  }, [sharing])
  async function sendShare(turn: Turn, link?: string) {
    try {
      const message = await share(turn, link)
      close()
      if (message) notify(message)
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) notify('Could not share this answer.')
    }
  }
  async function sendReport(reason: string) {
    try {
      await request('report', { reason, requestId: report || undefined })
      close()
      notify('Report sent. Thank you.')
    } catch {
      notify('Report could not be sent. Please try again.')
    }
  }
  const panelContent = () => {
    switch (panel) {
      case 'Share answer':
        return (
          sharing && (
            <>
              <p>
                Share just this question, answer and its sources. Anyone who receives a copy can forward it.
              </p>
              <button className="row" onClick={() => void sendShare(sharing)}>
                <FileText />
                <span>
                  <b>Plain text</b>
                  <small>Send or copy the answer with numbered sources.</small>
                </span>
                <ChevronRight />
              </button>
              <button
                className="row"
                disabled={!shareLink}
                onClick={() => void sendShare(sharing, shareLink)}
              >
                <Link2 />
                <span>
                  <b>CopticGPT link</b>
                  <small>Open a read-only copy with clickable references.</small>
                </span>
                <ChevronRight />
              </button>
              <p>
                The link contains the answer itself. Check for personal details before sharing. Shared copies
                cannot be recalled.
              </p>
            </>
          )
        )
      case 'Early Church writings':
        return (
          <Suspense fallback={<p role="status">Opening the library…</p>}>
            <EarlyWritings onRead={showReading} busy={!!busy || dictating} />
          </Suspense>
        )
      case 'Study library':
        return (
          <>
            <button className="row" onClick={() => open('Early Church writings')}>
              <LibraryBig /> Early Church writings <ChevronRight />
            </button>
            <LibraryPanel open={showGuide} status={status} share={shareAnswer} />
          </>
        )
      case 'Today':
        return (
          <>
            <h3>{coptic}</h3>
            <p>{civil} · Local calendar date</p>
            <Reflection
              item={reflection}
              open={() => showGuide(guides.find((g) => g.id === reflection[2])!)}
            />
            <button className="row" onClick={() => showGuide(guides.find((g) => g.id === 'hours')!)}>
              Explore the hours of prayer
              <ChevronRight />
            </button>
          </>
        )
      case 'Saved answers':
        return preview ? (
          <>
            <h3>{preview.question}</h3>
            <p className="prose" dir="auto">
              {preview.answer}
            </p>
            <AnswerSources turn={preview} />
            <CreateDocument turn={preview} />
            <button className="row" onClick={() => void shareAnswer(preview)}>
              <Share2 /> Share or copy answer
            </button>
            <button
              className="row"
              onClick={() => {
                bookmark(preview)
                setPreview(undefined)
              }}
            >
              <Trash2 /> Remove from saved
            </button>
          </>
        ) : saved.length ? (
          saved.map((t, i) => (
            <button className="row" key={i} onClick={() => setPreview(t)}>
              <Bookmark />
              <span>{t.question}</span>
              <ChevronRight />
            </button>
          ))
        ) : (
          <p>Use the bookmark below an answer to save it here on this device.</p>
        )
      case 'Search chats': {
        const matches = chats.filter((c) =>
          c.turns.some((t) => (t.question + ' ' + t.answer).toLowerCase().includes(query.toLowerCase())),
        )
        return (
          <>
            <div className="field">
              <Search />
              <input
                aria-label="Search chats"
                autoFocus
                placeholder="Search conversations"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {matches.length ? (
              matches.map((c) => (
                <button className="row" key={c.id} onClick={() => go(c.id)}>
                  <MessageCircle />
                  <span>{c.turns[0].question}</span>
                  <ChevronRight />
                </button>
              ))
            ) : (
              <p>{chats.length ? 'No matching conversations.' : 'Your questions will appear here.'}</p>
            )}
          </>
        )
      }
      case 'Offline models':
        return <OfflineModel initial={offlineChoice} onGuide={() => open('Offline guide & tools')} />
      case 'My offline books':
        return (
          <PrivateLibrary
            onRead={showReading}
            busy={!!busy || dictating}
            initialQuery={bookRef}
            incoming={incoming}
            onDecision={decideLibrary}
          />
        )
      case 'Offline guide & tools':
        return (
          <>
            <OfflineScripture onRead={showReading} busy={!!busy || dictating} />
            <button className="row" onClick={() => open('Early Church writings')}>
              <LibraryBig /> Early Church writings <ChevronRight />
            </button>
            <BooksSection onRead={showReading} busy={!!busy || dictating} />
            <details className="offlineSection">
              <summary>Coptic calendar, Synaxarium &amp; Agpeya</summary>
              <OfflineCalendar />
            </details>
            <button className="row" onClick={() => open('Voice')}>
              <Mic /> Dictation and reading aloud <ChevronRight />
            </button>
            <button className="row" onClick={() => open('Study library')}>
              <LibraryBig /> Browse study guides <ChevronRight />
            </button>
            <OfflineGuide
              chooseModel={(hash) => {
                chooseOffline(hash)
                open('Offline models')
              }}
            />
          </>
        )
      case 'Voice':
        return <VoiceSettings />
      case 'Settings':
        return (
          <>
            {dev && <p>Dev preview · {serverStatus.release}</p>}
            <button className="row" onClick={() => open('Voice')}>
              <Mic /> Voice
            </button>
            <label className="row">
              <input
                type="checkbox"
                checked={includeHistory}
                onChange={(e) => setIncludeHistory(e.target.checked)}
              />
              Include the last two exchanges for follow-up questions
            </label>
            {!provider && (
              <label className="row">
                <input
                  type="checkbox"
                  checked={restricted}
                  onChange={(e) => {
                    setRestricted(e.target.checked)
                    if (e.target.checked) setWeb(false)
                  }}
                />
                Request no storage by the AI provider
              </label>
            )}
            {restricted && !provider && (
              <p>Some models may be unavailable. Web search is off with this setting.</p>
            )}
            {missingModel ? (
              <p role="alert">Your previous free model is unavailable. Choose an AI model below.</p>
            ) : missingEffort && levelId && (!provider?.paid || menu) ? (
              <>
                <p role="alert">This model no longer supports your saved reasoning choice.</p>
                <button className="row" onClick={() => reasoningSettings.change(levelId, '')}>
                  Use the current model default
                </button>
              </>
            ) : null}
            {dev && <DevReasoners menus={serverStatus.paidMenus} {...reasoningSettings} />}
            <InstallApp />
            {!provider?.paid && <ProviderSettings />}
            <OfflineModel onGuide={() => open('Offline guide & tools')} />
            {!provider && status.model && (
              <>
                <label className="row">
                  AI model
                  <select
                    aria-label="AI model"
                    value={missingModel ? '' : (model ?? '')}
                    disabled={reasoningSettings.busy}
                    onChange={(e) => {
                      setPreference(e.target.value)
                      setIncludeHistory(false)
                    }}
                  >
                    {missingModel && (
                      <option value="" disabled>
                        Choose a free model
                      </option>
                    )}
                    {status.models?.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  {selected?.contextTokens ? (
                    <>
                      Context window of {selected.contextTokens.toLocaleString()} tokens.{' '}
                      {selected.outputTokens ? (
                        <>Up to {selected.outputTokens.toLocaleString()} output tokens. </>
                      ) : null}
                    </>
                  ) : null}
                  This list uses free models. Automatic lets OpenRouter choose. Capacity and privacy filters
                  can limit availability.{' '}
                  {selected && !selected.menu ? 'This model has no adjustable reasoning setting.' : ''}
                </p>
                {selected && <ReasoningPicker id={selected.id} menu={selected.menu} {...reasoningSettings} />}
              </>
            )}
            <label className="row">
              AI reply language
              <select
                aria-label="AI reply language"
                value={replyLanguage}
                onChange={(e) => setReplyLanguage(e.target.value)}
              >
                <option value="">Match my question</option>
                <option value="en">English</option>
                {replyLanguages.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <p>
              Online replies follow your question unless you choose a language here. Study guides are in
              English.
            </p>
            {(
              [
                ['Dark mode', dark, setDark],
                ['Larger text', large, setLarge],
                ['Keep chat history on this device', keep, changeHistory],
              ] as const
            ).map(([label, on, toggle]) => (
              <button className="row" key={label} role="switch" aria-checked={on} onClick={() => toggle(!on)}>
                <span>{label}</span>
                <span className="switch" />
              </button>
            ))}
            <p>
              {keep
                ? 'Up to 50 chats are stored in plain text on this device. History stays local unless you explicitly include earlier messages.'
                : 'Your chats disappear on reload. Bookmarked answers stay on this device.'}
            </p>
            <button className="row guideLink" onClick={() => open(companionTitle)}>
              <CircleHelp /> <span>{companionTitle}</span>
            </button>
            <button className="row" onClick={() => open('About & privacy')}>
              <CircleHelp /> About & privacy
            </button>
            <button className="row danger" onClick={() => open('Clear data')}>
              <Trash2 /> Clear chats and saved answers
            </button>
          </>
        )
      case 'Clear data':
        return (
          <>
            <p>This removes all chats and bookmarks from this device.</p>
            <button
              className="primary"
              onClick={() => {
                go('')
                setChats([])
                setSaved([])
                setIncludeHistory(false)
                const stamp = newId()
                setCleared(stamp)
                store('chats')
                store('saved')
                store('cleared', stamp)
              }}
            >
              Clear chats and bookmarks
            </button>
          </>
        )
      case companionTitle:
        return <CompanionGuide />
      case 'About & privacy':
        return (
          <>
            <p>
              CopticGPT is an independent Coptic Orthodox study project in preview. It has no official Church
              endorsement or affiliation with OpenAI. For personal spiritual guidance, speak with your priest
              or Father of Confession.
            </p>
            <p>
              The study guides are original summaries. Check important details in the referenced texts. AI can
              make mistakes.
            </p>
            <h3>Your data</h3>
            <p>
              Chats stay on this device by default. Offline answers and study guides stay here unless you
              share them. Online questions and relevant readings go to our search and AI providers, including
              Pinecone and OpenRouter. Providers may save online questions and use them for training. Keep
              private details out of your questions.
            </p>
            <p>
              Web search is optional and may send search terms to outside sites. If you connect your own
              provider, its prices and privacy terms apply.
            </p>
            <h3>App diagnostics</h3>
            <p>{diagnosticsNotice}</p>
          </>
        )
      case 'Choose a mode':
        return (
          <ChooseMode
            mode={mode}
            status={connection === 'ready' ? status : { ...status, model: null }}
            select={(value) => {
              if (value !== mode) {
                setWeb(false)
                setIncludeHistory(false)
              }
              qa('mode', value)
              setMode(value)
              setError('')
              close()
            }}
          />
        )
      case 'Report an answer':
        return (
          <>
            <p>Tell us what went wrong. Your chat stays private.</p>
            {['Incomplete', 'Incorrect', 'Offensive', 'Unsafe', 'Other'].map((reason) => (
              <button className="row" key={reason} onClick={() => sendReport(reason)}>
                {reason}
                <ChevronRight />
              </button>
            ))}
          </>
        )
    }
  }
  const privacy = (
    <button className="footnote" onClick={() => open('About & privacy')}>
      {dev ? 'Dev · ' : ''}
      {local
        ? 'On this device'
        : provider
          ? provider.paid
            ? 'Paid · ' + provider.paid.name
            : 'Your provider’s data terms apply'
          : restricted
            ? 'Limited retention requested'
            : 'AI providers may save your questions'}{' '}
      · Privacy & diagnostics
    </button>
  )
  const composer = (
    <form
      className="composer"
      onClick={(event) => {
        // Include the surrounding padding in the target, without stealing
        // native selection gestures or clicks on the controls below.
        if (event.target === event.currentTarget || (event.target as Element).matches('.tools')) {
          input.current?.focus()
        }
      }}
      onSubmit={(e) => {
        e.preventDefault()
        void ask(draft)
      }}
    >
      <textarea
        dir="auto"
        ref={input}
        aria-label="Ask a question"
        rows={1}
        disabled={!!busy}
        maxLength={1200}
        placeholder={
          local
            ? 'Ask on this device…'
            : home
              ? 'Ask about your faith in any language…'
              : 'Ask another question…'
        }
        value={draft}
        onChange={(e) => {
          if (local && !chosen) setMode('offline')
          if (!local) draftEdit()
          setDraft(e.target.value)
        }}
        onKeyDown={(e) => {
          if (
            e.key === 'Enter' &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            !matchMedia('(pointer: coarse)').matches
          ) {
            e.preventDefault()
            void ask(draft)
          }
        }}
      />
      {draft.length > 1200 && (
        <p role="alert">Shorten your question by {draft.length - 1200} characters before sending.</p>
      )}
      <div className="tools">
        <button
          className="mode"
          type="button"
          aria-label={waiting ? 'Connecting' : modes[mode]}
          disabled={!!busy}
          onClick={() => open('Choose a mode')}
        >
          <ModeIcon />
          <span>
            {waiting ? (
              'Connecting…'
            ) : mode === 'deep' ? (
              <>
                CopticDeep
                <wbr />
                Research
              </>
            ) : (
              modes[mode]
            )}
          </span>
          <ChevronDown />
        </button>
        {!local && (
          <button
            className="webToggle"
            type="button"
            aria-label="Web"
            aria-pressed={web}
            title={
              restricted && !provider
                ? 'Turn off restricted routing in Settings to search the web'
                : 'Allow web search when needed'
            }
            disabled={!!busy || (restricted && !provider)}
            onClick={() => {
              qa(web ? 'web_off' : 'web_on')
              setWeb(!web)
              setIncludeHistory(false)
            }}
          >
            <Globe aria-hidden="true" />
            <span>Web</span>
            {web && <Check aria-hidden="true" />}
          </button>
        )}
        <Dictate
          busy={!!busy}
          onSetup={() => open('Voice')}
          onTranscript={(text) => {
            if (local && !chosen) setMode('offline')
            setDraft((previous) => (previous.trim() ? previous.trimEnd() + ' ' : '') + text)
            input.current?.focus()
          }}
        />
        {busy ? (
          <button
            className="send"
            type="button"
            aria-label="Stop"
            onClick={(event) => {
              // React reuses this button as Submit before its default click runs.
              event.preventDefault()
              qa('stop', mode)
              setDraft(busy)
              cancel()
            }}
          >
            <Square />
          </button>
        ) : (
          <button
            className="send"
            type="submit"
            aria-label="Send question"
            disabled={
              dictating ||
              !draft.trim() ||
              draft.length > 1200 ||
              (onlineUnavailable && !privateRequest(draft, false))
            }
          >
            <ArrowUp />
          </button>
        )}
      </div>
      {connection === 'unavailable' && navigator.onLine && !busy && (
        <button type="button" className="row" onClick={reconnect}>
          <RefreshCw /> Reconnect
        </button>
      )}
      {!local && connection === 'ready' && reviewModel && !busy && (
        <button type="button" className="row" onClick={() => open('Settings')}>
          <Settings /> Review model settings
        </button>
      )}
    </form>
  )
  const setup = (
    <section className="offlineSetup">
      <p>
        Try “1 John 5:16”, “Fathers on 1 John 5:16” or “What’s the Coptic date today?” before installing a
        model.
      </p>
      <OfflineModel onGuide={() => open('Offline guide & tools')} />
      <button className="row" onClick={() => open('Study library')}>
        <LibraryBig /> Browse study guides <ChevronRight />
      </button>
    </section>
  )
  const brand = (
    <button className="brand" onClick={() => go('')}>
      <img src="/cross.png" alt="" />
      CopticGPT
    </button>
  )
  const detail = guides.find((g) => g.id === reflection[2])!
  return (
    <div className={'app' + (collapsed ? ' collapsed' : '') + (mobile ? ' expanded' : '')}>
      {mobile && (
        <button
          tabIndex={-1}
          aria-label="Close navigation"
          className="shade"
          onClick={() => setMobile(false)}
        />
      )}
      <aside
        id="navigation"
        role={mobile ? 'dialog' : undefined}
        aria-label="Navigation"
        aria-modal={mobile || undefined}
      >
        <header>
          {brand}
          <button aria-label="Collapse sidebar" className="icon desktop" onClick={() => collapse(true)}>
            <PanelLeft />
          </button>
          <button
            ref={closeMenu}
            aria-label="Close sidebar"
            className="icon phone"
            onClick={() => setMobile(false)}
          >
            <X />
          </button>
        </header>
        <button
          className="primary new"
          onClick={() => {
            // Mount the new composer before focusing, within the same tap.
            flushSync(() => go(''))
            input.current?.focus()
          }}
        >
          <Plus /> New chat
        </button>
        <nav>
          <button onClick={() => open('Search chats')}>
            <Search />
            Search chats<kbd>⌘ K</kbd>
          </button>
          <button onClick={() => open('Study library')}>
            <LibraryBig />
            Study library
          </button>
          <button onClick={() => open('Offline guide & tools')}>
            <Smartphone /> Offline tools
          </button>
          <button onClick={() => open('Saved answers')}>
            <Bookmark />
            Saved answers
          </button>
        </nav>
        <section className="recent">
          <h4>Recent chats</h4>
          {chats.length ? (
            chats.map((c) => (
              <div key={c.id} className={current === c.id ? 'selected' : ''}>
                <button onClick={() => go(c.id)}>{c.turns[0].question}</button>
                <button
                  className="icon"
                  aria-label="Delete chat"
                  onClick={() => {
                    if (c.id === current) go('')
                    const persist = keep && read('history', true)
                    const updated = (persist ? read('chats', chats) : chats).filter((v) => v.id !== c.id)
                    setChats(updated)
                    if (persist) store('chats', updated)
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))
          ) : (
            <p>Your chats will appear here.</p>
          )}
        </section>
        <Reflection item={reflection} open={() => showGuide(detail)} />
        <nav className="last">
          <button className="guideLink" onClick={() => open(companionTitle)}>
            <CircleHelp /> <span>{companionTitle}</span>
          </button>
          <button onClick={() => open('Settings')}>
            <Settings /> Settings
          </button>
        </nav>
      </aside>
      <main inert={mobile}>
        <header className="top">
          {collapsed && (
            <button aria-label="Expand sidebar" className="icon desktop" onClick={() => collapse(false)}>
              <PanelLeft />
            </button>
          )}
          <button
            ref={openMenu}
            className="icon phone"
            aria-label="Open menu"
            aria-controls="navigation"
            aria-expanded={mobile}
            onClick={() => setMobile(true)}
          >
            <Menu />
          </button>
          <div className="phone">{brand}</div>
          <button className="date desktop" onClick={() => open('Today')}>
            <CalendarDays />
            {civil}
            {coptic && (
              <>
                <i />
                {coptic}
              </>
            )}
          </button>
          <button
            className="icon theme"
            aria-label={dark ? 'Light mode' : 'Dark mode'}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </header>
        {home ? (
          <div className="home">
            <div className="landscape" />
            <div className="welcome">
              <button className="date phone" onClick={() => open('Today')}>
                <CalendarDays />
                {coptic || civil}
              </button>
              <div className="ornament">
                <span />
                <img src="/cross.png" alt="" />
                <span />
              </div>
              <h1>Peace be with you</h1>
              <p className="intro">
                An AI Coptic Servant here to help you on your journey in the Coptic Orthodox Faith.
              </p>
              {composer}
              {privacy}
              {error && (
                <p className="error" role="alert">
                  {error}
                  {evidence?.requestId && <RequestReference id={evidence.requestId} />}
                </p>
              )}
              {setupNeeded ? (
                setup
              ) : (
                <>
                  <div className="cards">
                    {guides.slice(round * 4, round * 4 + 4).map((g) => {
                      const Icon = symbols[g.topic]
                      return (
                        <button key={g.id} onClick={() => showGuide(g)}>
                          <div>
                            <span>
                              <Icon />
                            </span>
                            <ArrowUpRight />
                          </div>
                          <strong>{g.question}</strong>
                        </button>
                      )
                    })}
                  </div>
                  <button
                    className="refresh"
                    onClick={() => setRound((round + 1) % Math.ceil(guides.length / 4))}
                  >
                    <RefreshCw />
                    More questions
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="conversation">
            <div className="scroll">
              <div className="thread">
                {turns.map((t, i) => (
                  <article key={i}>
                    <div className="user" dir="auto">
                      {t.question}
                    </div>
                    <h3>
                      <img
                        src="/cross.png"
                        width={32}
                        height={32}
                        alt=""
                        onError={(e) => {
                          const image = e.currentTarget
                          if (!image.src.endsWith('/icon-192.png')) image.src = '/icon-192.png'
                        }}
                      />
                      CopticGPT{' '}
                      <small>
                        {t.kind === 'Guide'
                          ? 'Study guide'
                          : t.kind === 'Search'
                            ? 'Sources'
                            : t.kind === 'Offline'
                              ? 'Offline'
                              : dev
                                ? (t.model?.split('/').pop()?.replace(':free', '') ?? t.kind)
                                : null}
                      </small>
                    </h3>
                    <div className="prose" dir="auto">
                      {t.answer}
                    </div>
                    <AnswerSources turn={t} />
                    <GuidePassage turn={t} />
                    {i === turns.length - 1 &&
                      !busy &&
                      !privateRequest(t.question) &&
                      /[0-9٠-٩۰-۹]\s*[:.：]\s*[0-9٠-٩۰-۹]/u.test(t.question) && (
                        <RelatedBookPages
                          question={t.question}
                          open={(ref) => {
                            setBookRef(ref)
                            open('My offline books')
                          }}
                        />
                      )}
                    <CreateDocument turn={t} />
                    <div className="actions">
                      <button
                        aria-label="Save answer"
                        className="icon"
                        aria-pressed={saved.some((s) => sameTurn(s, t))}
                        onClick={() => bookmark(t)}
                      >
                        <Bookmark />
                      </button>
                      <button
                        aria-label="Share or copy answer"
                        className="icon"
                        onClick={() => void shareAnswer(t)}
                      >
                        <Share2 />
                      </button>
                      <ReadAloud text={t.answer} language={t.replyLanguage} onSetup={() => open('Voice')} />
                      {(t.kind === 'AI' || (t.kind === 'Search' && t.requestId)) && (
                        <button
                          aria-label="Report answer"
                          className="icon"
                          onClick={() => {
                            setReport(t.requestId ?? '')
                            open('Report an answer')
                          }}
                        >
                          <Flag />
                        </button>
                      )}
                    </div>
                    {i === turns.length - 1 && !busy && (
                      <div className="related">
                        {t.related?.map((id) => {
                          const g = guides.find((item) => item.id === id)
                          if (!g) return null
                          return (
                            <button key={id} onClick={() => add(localAnswer(g.question))}>
                              {g.question}
                              <ChevronRight />
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </article>
                ))}
                {busy && (
                  <>
                    <div className="user" dir="auto">
                      {busy}
                    </div>
                    {progress ? (
                      <ResearchProgress
                        steps={progress}
                        evidence={evidence}
                        guide={readingNow}
                        keepGuide={keepReading}
                        dev={dev}
                      />
                    ) : (
                      <p role="status">
                        {privateRequest(busy) && offline.state !== 'running'
                          ? 'Searching your books on this device…'
                          : offline.message || 'Answering on this device…'}
                      </p>
                    )}
                  </>
                )}
                {local && !busy && (
                  <button className="row" onClick={() => open('Offline guide & tools')}>
                    <Smartphone /> Offline guide &amp; tools <ChevronRight />
                  </button>
                )}
                <div ref={bottom} />
              </div>
            </div>
            <div className="dock">
              {error && (
                <p className="error" role="alert">
                  {error}
                  {evidence?.requestId && <RequestReference id={evidence.requestId} />}
                </p>
              )}
              {composer}
              {privacy}
            </div>
          </div>
        )}
      </main>
      {panel && (
        <Dialog title={panel} close={close} key={panel}>
          {panelContent()}
          {notice && <p role="status">{notice}</p>}
        </Dialog>
      )}
      {!panel && notice && (
        <div className="toast" role="status">
          <Check />
          {notice}
        </div>
      )}
    </div>
  )
}
