import { qa } from './qa.ts'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  BookOpen,
  BookOpenCheck,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Church,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Footprints,
  HandHeart,
  Landmark,
  Sunrise,
  Cross,
  Droplets,
  DoorOpen,
  Globe,
  GraduationCap,
  Library,
  ListChecks,
  Music,
  Presentation,
  Search,
  Share2,
  Sparkles,
  Sun,
  Table2,
  UserRound,
  WifiOff,
  Workflow,
  X,
} from 'lucide-react'
import { guides, safetyAnswer, sourceLink, topics, type Guide, type Turn } from './library.ts'
import { commentaryEditions } from './commentaryEditions.ts'
import { orthodoxyChapters } from './orthodoxyGuides.ts'
import { saveMobileFile } from './mobileFiles.ts'
import { modes, native, request, type Status, type Mode } from './client.ts'

export const symbols: Record<string, typeof BookOpen> = {
  Scripture: BookOpen,
  Prayer: Flame,
  Saints: UserRound,
  Liturgy: Church,
  Psalmody: Music,
  Ministry: GraduationCap,
  Foundations: Sunrise,
  Christ: Cross,
  Sacraments: Droplets,
  Church: HandHeart,
  'Daily life': Footprints,
  Newcomers: DoorOpen,
  History: Landmark,
}
export const modeIcons = { agent: Workflow, ai: Sparkles, deep: Brain, offline: WifiOff }
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-label={title}
    >
      <div className="dialogContent">
        <header>
          <h2>{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
function BookSearch({ status, share }: { status: Status; share: (turn: Turn) => void }) {
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<Turn>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      pending.current?.abort()
      pending.current = null
    },
    [],
  )
  async function search() {
    const question = query.trim()
    if (!question || pending.current || !status.searchable) return
    setError('')
    const safety = safetyAnswer(question)
    setResult(safety)
    if (safety) return
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    const timer = setTimeout(() => controller.abort(), 62000)
    try {
      const answer = await request<Turn>(
        'ask',
        {
          mode: 'search',
          question,
          consent: 'search/' + status.index,
          history: [],
          deep: false,
        },
        controller.signal,
      )
      if (pending.current === controller) setResult(answer)
    } catch {
      if (pending.current === controller) setError('Could not search the library. Please try again.')
    } finally {
      clearTimeout(timer)
      if (pending.current === controller) {
        pending.current = null
        setLoading(false)
      }
    }
  }
  if (!status.searchable) return <p>Book search is unavailable. The study guides work on this device.</p>
  return (
    <>
      <form
        className="bookSearch"
        onSubmit={(e) => {
          e.preventDefault()
          void search()
        }}
      >
        <div className="field">
          <Search />
          <input
            aria-label="Search books"
            placeholder="Name, phrase or passage…"
            value={query}
            maxLength={1200}
            dir="auto"
            disabled={loading}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <p>Searches the online library.</p>
        <button type="submit" className="primary" disabled={!query.trim() || loading}>
          Search books
        </button>
      </form>
      {loading && <p role="status">Searching books…</p>}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {result && (
        <section aria-label="Book search results">
          <h3 dir="auto">{result.question}</h3>
          <p className="prose" dir="auto">
            {result.answer}
          </p>
          <AnswerSources turn={result} />
          <button className="row" onClick={() => share(result)}>
            <Share2 /> Share or copy answer
          </button>
        </section>
      )}
    </>
  )
}
export function LibraryPanel({
  open,
  status,
  share,
}: {
  open: (guide: Guide) => void
  status: Status
  share: (turn: Turn) => void
}) {
  const [books, setBooks] = useState(false)
  const [q, setQ] = useState('')
  const [topic, setTopic] = useState('All')
  const filtered = guides.filter(
    (g) =>
      (topic === 'All' || g.topic === topic) &&
      [g.question, g.answer, g.terms, g.source].join(' ').toLowerCase().includes(q.toLowerCase()),
  )
  return (
    <>
      <div className="libraryTabs" role="group" aria-label="Library sections">
        <button aria-pressed={!books} onClick={() => setBooks(false)}>
          <BookOpenCheck /> Study guides
        </button>
        <button aria-pressed={books} onClick={() => setBooks(true)}>
          <Library /> Book search
        </button>
      </div>
      {books ? (
        <BookSearch key={status.index} status={status} share={share} />
      ) : (
        <>
          <div className="field">
            <Search />
            <input
              aria-label="Search guides"
              placeholder="Search study guides"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="filters">
            {['All', ...topics].map((t) => (
              <button key={t} aria-pressed={topic === t} onClick={() => setTopic(t)}>
                {t}
              </button>
            ))}
          </div>
          {topic === 'All' && !q && (
            <details className="studyCourse">
              <summary>
                <span>
                  What is Coptic Orthodoxy?<small>Follow the lessons in order</small>
                </span>
                <ChevronDown />
              </summary>
              {orthodoxyChapters.map(({ title, ids }) => (
                <details key={title}>
                  <summary>{title}</summary>
                  {ids.map((id) => {
                    const g = guides.find((item) => item.id === id)
                    return (
                      g && (
                        <button className="row" key={id} onClick={() => open(g)}>
                          <span>{g.question}</span>
                          <ChevronRight />
                        </button>
                      )
                    )
                  })}
                </details>
              ))}
            </details>
          )}
          {filtered.map((g) => {
            const Icon = symbols[g.topic]
            return (
              <button className="row" key={g.id} onClick={() => open(g)}>
                <Icon />
                <span>
                  {g.question}
                  <small>{g.source}</small>
                </span>
                <ChevronRight />
              </button>
            )
          })}
          {!filtered.length && <p>No guides found. Try a broader search.</p>}
        </>
      )}
    </>
  )
}

export function ChooseMode({
  mode,
  status,
  select,
}: {
  mode: Mode
  status: Status
  select: (value: Mode) => void
}) {
  const descriptions = {
    agent: 'Use tools, research the library and create Word, PowerPoint or Excel files.',
    ai: 'Get a quick answer with citations, exact lookups and optional web search.',
    deep: 'Compare several sources in depth. Takes longer and can include web research.',
    offline: 'Answer on this device using a downloaded model. Questions stay here.',
  }
  return (
    <>
      {(Object.keys(modes) as Mode[]).map((m) => {
        const Icon = modeIcons[m]
        return (
          <button
            key={m}
            className="row modeOption"
            aria-pressed={mode === m}
            disabled={m !== 'offline' && !status.model}
            onClick={() => select(m)}
          >
            <Icon />
            <span>
              {modes[m]}
              <small>{descriptions[m]}</small>
            </span>
            {mode === m && <Check />}
          </button>
        )
      })}
      {!status.model && <p>Online modes are unavailable. You can still read the study guides.</p>}
    </>
  )
}
export function Reflection({ item, open }: { item: string[]; open: () => void }) {
  return (
    <button className="reflection" onClick={open}>
      <span>
        <Sun /> Daily reflection
      </span>
      <em>{item[0]}</em>
      <small>
        {item[1]} <ChevronRight />
      </small>
    </button>
  )
}
const formats = [
  { id: 'docx', name: 'Word', icon: FileText },
  { id: 'pptx', name: 'PowerPoint', icon: Presentation },
  { id: 'xlsx', name: 'Spreadsheet', icon: Table2 },
] as const
type Format = (typeof formats)[number]['id']

export function CreateDocument({ turn }: { turn: Turn }) {
  if (turn.kind !== 'Offline' && turn.kind !== 'Guide' && (turn.kind !== 'AI' || turn.workflow !== 'agent'))
    return null
  return <ExportOptions key={turn.requestId ?? turn.question + turn.answer} turn={turn} />
}

function ExportOptions({ turn }: { turn: Turn }) {
  const [busy, setBusy] = useState<Format>()
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState<{ url: string; filename: string }>()
  const [saved, setSaved] = useState(false)
  const current = useRef<Worker | null>(null)
  const suggested =
    /\b(?:docx?|document|handout|worksheet|essay|report|slides?|slide[ -]?deck|presentation|powerpoint|pptx?|spreadsheet|excel|xlsx?|workbook)\b|ملف|مستند|شرائح|عرض تقديمي|جدول بيانات/i.test(
      turn.question,
    )
  useEffect(
    () => () => {
      current.current?.terminate()
    },
    [],
  )
  useEffect(
    () => () => {
      if (ready) URL.revokeObjectURL(ready.url)
    },
    [ready],
  )
  function create(format: Format) {
    if (current.current) return
    qa('export')
    setBusy(format)
    setFailed(false)
    setReady(undefined)
    setSaved(false)
    function finish() {
      current.current?.terminate()
      current.current = null
      setBusy(undefined)
    }
    function fail() {
      finish()
      qa('export_failed')
      setFailed(true)
    }
    try {
      const worker = new Worker(new URL('./document.worker.ts', import.meta.url), { type: 'module' })
      current.current = worker
      worker.onerror = worker.onmessageerror = fail
      worker.onmessage = async ({ data }: MessageEvent<unknown>) => {
        if (!(data instanceof Blob) || !data.size) return fail()
        const filename = 'CopticGPT.' + format
        if (native) {
          try {
            const stored = await saveMobileFile(filename, data)
            if (stored) qa('export_ready')
            setSaved(stored)
            finish()
          } catch {
            fail()
          }
          return
        }
        finish()
        qa('export_ready')
        const url = URL.createObjectURL(data)
        setReady({ url, filename })
        const link = document.createElement('a')
        link.download = filename
        link.href = url
        document.body.append(link)
        link.click()
        link.remove()
      }
      const title = Array.from(turn.question.replace(/\s+/g, ' ').trim())
      worker.postMessage({
        format,
        question: title.length > 110 ? title.slice(0, 109).join('') + '…' : title.join(''),
        answer: turn.answer,
        sources: turn.sources,
        links: turn.sources.map((_, i) => sourceLink(turn, i)?.href ?? null),
      })
    } catch {
      fail()
    }
  }
  return (
    <details className="createDocument" open={suggested}>
      <summary>
        <FileText aria-hidden="true" /> Create document <ChevronDown aria-hidden="true" />
      </summary>
      <p>Created on this device from a short question title, this answer and its references.</p>
      <div className="exportFormats">
        {formats.map(({ id, name, icon: Icon }) => (
          <button key={id} type="button" disabled={!!busy} onClick={() => create(id)}>
            <Icon aria-hidden="true" />
            <span>{name}</span>
            <small>.{id}</small>
          </button>
        ))}
      </div>
      {busy && <p role="status">Preparing .{busy}…</p>}
      {saved && <p role="status">Document saved.</p>}
      {failed && <p role="alert">Could not create this file. Try again or share the text.</p>}
      {ready && (
        <a href={ready.url} download={ready.filename}>
          <Download aria-hidden="true" /> Download {ready.filename}
        </a>
      )}
    </details>
  )
}

export function RequestReference({ id, dev = false }: { id: string; dev?: boolean }) {
  const [copied, setCopied] = useState(false)
  const [reveal, setReveal] = useState(false)
  const code = useRef<HTMLElement>(null)
  if (typeof id !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(id)) return null
  async function copy() {
    try {
      await navigator.clipboard.writeText(id)
      setCopied(true)
    } catch {
      setReveal(true)
      requestAnimationFrame(() => {
        if (code.current) window.getSelection()?.selectAllChildren(code.current)
      })
    }
  }
  return (
    <button
      type="button"
      className="requestRef"
      onClick={copy}
      aria-label={dev ? 'Copy request ID ' + id : 'Copy support code'}
    >
      <span>{dev ? 'Request ID' : 'Copy support code'}</span>
      {(dev || reveal) && <code ref={code}>{id}</code>}
      {copied ? (
        <>
          <Check aria-hidden="true" />
          <span role="status">Copied</span>
        </>
      ) : (
        <Copy aria-hidden="true" />
      )}
    </button>
  )
}

export function ResearchProgress({
  steps,
  evidence,
  guide,
  keepGuide,
  dev = false,
}: {
  steps: string[]
  evidence?: Turn
  guide?: Turn
  keepGuide?: () => void
  dev?: boolean
}) {
  const [elapsed, setElapsed] = useState(0)
  const card = useRef<HTMLDivElement>(null)
  const latest = steps.at(-1) ?? 'Reading your question'
  const arabic = guide && /\p{Script=Arabic}/u.test(guide.answer)
  const paragraphs = guide?.answer.split(/\n\s*\n/).filter(Boolean) ?? []
  const firstNoteIndex = Math.max(0, paragraphs.findIndex((item) => /\[1\]/.test(item)))
  const active = dev
    ? latest
    : /commentar|patristic|Fathers|Catena/.test(latest)
      ? 'Checking commentaries…'
      : /library|sources|evidence|references/.test(latest)
        ? 'Checking sources…'
        : /web/i.test(latest)
          ? 'Searching the web…'
          : /answer|response|provider|Working|Retrying/i.test(latest)
            ? 'Writing your answer…'
            : 'Reading your question…'
  useEffect(() => {
    const started = performance.now()
    const timer = setInterval(() => setElapsed(Math.floor((performance.now() - started) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    const el = card.current
    const scroll = el?.closest('.scroll')
    if (
      el &&
      scroll &&
      !el.querySelector('details[open]') &&
      el.getBoundingClientRect().top < scroll.getBoundingClientRect().bottom
    ) {
      if (el.offsetHeight > scroll.clientHeight) return
      el.scrollIntoView({ block: 'nearest' })
    }
  }, [active, evidence, guide])
  const earlier = steps.slice(0, -1).reverse()
  return (
    <div className="research" ref={card}>
      <div className="researchLine">
        <span className="workingMark" aria-hidden="true">
          <Sparkles />
        </span>
        <span role="status" aria-live="polite" aria-atomic="true" dir="auto">
          {active}
        </span>
        <span className="elapsed" role="timer" aria-label="Elapsed time">
          {elapsed}s
        </span>
      </div>
      {guide && keepGuide && (
        <section
          className="readyGuide"
          dir={arabic ? 'rtl' : 'ltr'}
          aria-label={arabic ? 'شرح محفوظ' : 'Saved commentary'}
        >
          <h3>
            <BookOpen aria-hidden="true" />
            {arabic ? 'شرح محفوظ' : 'Saved commentary'}
          </h3>
          <p>{paragraphs[firstNoteIndex]}</p>
          <details>
            <summary>
              <ChevronDown aria-hidden="true" />
              {arabic ? 'اقرأ الشرح والمصادر' : 'Read notes and sources'}
            </summary>
            {paragraphs.slice(firstNoteIndex + 1).map((p, index) => (
              <p key={index}>{p}</p>
            ))}
            <AnswerSources turn={guide} provisional />
          </details>
          <button type="button" onClick={keepGuide}>
            {arabic ? 'احتفظ بالشرح وأوقف الانتظار' : 'Keep this guide and stop waiting'}
          </button>
        </section>
      )}
      {dev && earlier.length > 0 && (
        <details
          onToggle={(e) => {
            if (e.currentTarget.open) card.current?.scrollIntoView({ block: 'nearest' })
          }}
        >
          <summary>
            <ChevronDown aria-hidden="true" /> Earlier activity ({earlier.length})
          </summary>
          <ul>
            {earlier.map((item, i) => (
              <li key={i} dir="auto">
                {item}
              </li>
            ))}
          </ul>
        </details>
      )}
      {evidence && evidence.sources.length > 0 && (
        <div className="pendingSources">
          <strong>Sources found so far</strong>
          <AnswerSources turn={evidence} provisional />
        </div>
      )}
      {dev && evidence?.requestId && <RequestReference id={evidence.requestId} dev />}
    </div>
  )
}

function FurtherReading({ turn }: { turn: Turn }) {
  const reading = commentaryEditions(turn.question)
  if (!reading) return null
  const cited = new Set(turn.sources.map((_, i) => sourceLink(turn, i)?.href))
  const links = reading.links.filter(({ href }) => !cited.has(href))
  if (!links.length) return null
  return (
    <section lang={reading.lang} dir={reading.lang === 'ar' ? 'rtl' : 'ltr'} aria-label={reading.heading}>
      <small>{reading.heading}</small>
      {links.map(({ href, title, authors }) => (
        <a className="row" key={href} href={href} hrefLang="ar" target="_blank" rel="noopener noreferrer">
          <BookOpen aria-hidden="true" />
          <span dir="auto" style={{ textAlign: 'start' }}>
            {title}
            <small>{authors}</small>
          </span>
          <ExternalLink aria-hidden="true" />
        </a>
      ))}
    </section>
  )
}

export function AnswerSources({ turn, provisional = false }: { turn: Turn; provisional?: boolean }) {
  const tools = Array.isArray(turn.tools)
    ? turn.tools.filter((item) => typeof item === 'string' && item.trim())
    : []
  return (
    <>
      {turn.debug && tools.length > 0 && (
        <div className="activity" role="group" aria-label="Research activity">
          <ListChecks aria-hidden="true" />
          <span>{tools.join(' · ')}</span>
        </div>
      )}
      <div className="sources">
        {turn.sources.map((source, i) => {
          const link = sourceLink(turn, i)
          const href =
            link?.href ?? (turn.kind !== 'AI' ? guides.find((g) => g.source === source)?.href : undefined)
          return (
            <div key={i} className={link ? 'linkedSource' : undefined}>
              {link ? <Globe aria-hidden="true" /> : <BookOpen aria-hidden="true" />}
              {(turn.kind === 'AI' ||
                ((turn.kind === 'Guide' || turn.kind === 'Offline') && turn.sources.length > 1)) && (
                <span>[{i + 1}]</span>
              )}
              {href ? (
                <a href={href} rel="noopener noreferrer" target="_blank">
                  <bdi>{source}</bdi>
                  {link && (
                    <small>
                      {link.hostname} <ExternalLink aria-hidden="true" />
                    </small>
                  )}
                </a>
              ) : (
                <bdi>{source}</bdi>
              )}
            </div>
          )
        })}
      </div>
      {!provisional && turn.kind !== 'Help' && <FurtherReading turn={turn} />}
      {!provisional && turn.debug && (
        <details className="devTrace">
          <summary>
            {turn.debug.model} · {(turn.debug.elapsed / 1000).toFixed(2)}s ·{' '}
            {turn.kind === 'AI' && turn.debug.issue
              ? 'Recovered after ' + turn.debug.issue
              : (turn.debug.issue ?? 'OK')}
          </summary>
          {turn.debug.effort && <div>Reasoning · {turn.debug.effort}</div>}
          {turn.debug.usage && (
            <div>
              {turn.debug.usage.input ?? '–'} in · {turn.debug.usage.output ?? '–'} out
              {turn.debug.usage.reasoning != null && ' (' + turn.debug.usage.reasoning + ' reasoning)'}
              {turn.debug.usage.cost != null && ' · $' + turn.debug.usage.cost.toFixed(6)}
            </div>
          )}
          {turn.debug.steps.map((step, i) => (
            <div key={i}>
              {step.ms} ms ·{' '}
              {step.stage === 'planner_slot'
                ? 'Free request reserved for planning'
                : step.stage === 'answer_slot'
                  ? 'Free request reserved for an answer'
                  : step.stage}
              {step.count != null ? ' (' + step.count + ')' : ''}
            </div>
          ))}
        </details>
      )}
      {!provisional && turn.requestId && (turn.debug || turn.kind === 'Search') && (
        <RequestReference id={turn.requestId} dev={!!turn.debug} />
      )}
    </>
  )
}
