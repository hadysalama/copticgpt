import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MessageSquarePlus,
  Search,
} from 'lucide-react'
import { earlyWorks, openEarlyWork, type EarlyWork } from './earlyWorks.ts'
import { searchEarlyTexts, type EarlyHit } from './earlySearch.ts'
import type { Turn } from './library.ts'
import './earlyWritings.css'

type Actions = { onRead: (turn: Turn) => void; busy: boolean }
type Sections = Awaited<ReturnType<typeof openEarlyWork>>

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const editions = new Map<string, number>()
const catalog = earlyWorks.map((work) => {
  const name = work.author + ' · ' + work.work
  editions.set(name, (editions.get(name) ?? 0) + 1)
  return { work, name, search: normalize(work.title) }
})
const byId = new Map(catalog.map((item) => [item.work.id, item]))
type Row = (typeof catalog)[number] & { hit?: EarlyHit }
type Reading = { work: EarlyWork; hit?: EarlyHit }

function WorkLabel({ work, name, hit }: Row) {
  return (
    <span>
      <strong>{work.work}</strong>
      {work.author}
      {(editions.get(name) ?? 0) > 1 && <small>{work.edition}</small>}
      {!work.sections && work.note && <small>{work.note}</small>}
      {hit && (
        <span className="earlyHit">
          <b>{hit.label}</b>
          {hit.snippet}
        </span>
      )}
    </span>
  )
}

export function EarlyWritings({ onRead, busy }: Actions) {
  const [query, setQuery] = useState('')
  const [offline, setOffline] = useState(true)
  const [reading, setReading] = useState<Reading>()
  const [matches, setMatches] = useState<EarlyHit[] | 'searching' | 'error'>()
  const request = useRef<AbortController>(null)
  const input = useRef<HTMLInputElement>(null)
  const shelf = useRef<HTMLDivElement>(null)
  const position = useRef<{ top: number; index: number }>(null)

  useEffect(() => () => request.current?.abort(), [])

  useLayoutEffect(() => {
    if (reading || !position.current || !shelf.current) return
    const { top, index } = position.current
    shelf.current.scrollTop = top
    const row = shelf.current.children[index]
    if (row instanceof HTMLElement) row.focus({ preventScroll: true })
    position.current = null
  }, [reading])

  if (reading) return <Reader {...reading} back={() => setReading(undefined)} onRead={onRead} busy={busy} />

  const words = normalize(query).split(' ')
  const results: Row[] =
    matches === undefined
      ? catalog.filter(
          ({ work, search }) =>
            (!offline || work.sections > 0) && words.every((word) => search.includes(word)),
        )
      : Array.isArray(matches)
        ? matches.flatMap((hit) => {
            const row = byId.get(hit.id)
            return row && hit.index >= 0 && hit.index < row.work.sections ? [{ ...row, hit }] : []
          })
        : []
  function filter(text: string, onlyOffline: boolean) {
    request.current?.abort()
    setMatches(undefined)
    if (shelf.current) shelf.current.scrollTop = 0
    setQuery(text)
    setOffline(onlyOffline)
  }
  async function search() {
    if (!query.trim() || matches === 'searching') return
    const job = new AbortController()
    request.current = job
    input.current?.blur()
    if (shelf.current) shelf.current.scrollTop = 0
    setMatches('searching')
    try {
      const hits = await searchEarlyTexts(query.trim(), job.signal)
      if (!job.signal.aborted) setMatches(hits)
    } catch {
      if (!job.signal.aborted) setMatches('error')
    } finally {
      if (request.current === job) request.current = null
    }
  }
  return (
    <div className="earlyWritings">
      <form
        className="earlySearch"
        role="search"
        onSubmit={(event) => {
          event.preventDefault()
          void search()
        }}
      >
        <Search aria-hidden="true" />
        <input
          ref={input}
          type="search"
          aria-label="Search by title or author"
          placeholder="Title or author"
          enterKeyHint="search"
          maxLength={160}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => filter(event.target.value, offline)}
        />
        <button type="submit" disabled={!query.trim() || matches === 'searching'}>
          Search text
        </button>
      </form>
      <div className="earlyFilters">
        {matches === undefined ? (
          <button type="button" role="switch" aria-checked={offline} onClick={() => filter(query, !offline)}>
            <span className="switch" /> Offline only
          </button>
        ) : (
          <button type="button" onClick={() => filter(query, offline)}>
            <ArrowLeft aria-hidden="true" /> {matches === 'searching' ? 'Cancel' : 'Back to titles'}
          </button>
        )}
        <span role="status">
          {matches === undefined
            ? results.length + (results.length === 1 ? ' title' : ' titles')
            : matches === 'searching'
              ? 'Searching offline…'
              : matches === 'error'
                ? ''
                : results.length + (results.length === 1 ? ' match' : ' matches')}
        </span>
      </div>
      <div
        ref={shelf}
        className="earlyShelf"
        role="region"
        aria-label={matches === undefined ? 'Writings' : 'Text matches'}
      >
        {results.map((row, index) => {
          const { work, hit } = row
          return work.sections > 0 ? (
            <button
              key={work.id + '-' + (hit?.index ?? '')}
              type="button"
              className="earlyRow"
              onClick={() => {
                position.current = { top: shelf.current?.scrollTop ?? 0, index }
                setReading({ work, hit })
              }}
            >
              {!hit && <BookOpen aria-hidden="true" />}
              <WorkLabel {...row} />
              <ChevronRight aria-hidden="true" />
            </button>
          ) : (
            <a key={work.id} className="earlyRow" href={work.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              <WorkLabel {...row} />
              <small>Online</small>
            </a>
          )
        })}
        {matches === 'error' ? (
          <div className="earlyEmpty">
            <p role="alert">The offline texts couldn’t be searched. Try again or browse by title.</p>
          </div>
        ) : (
          !results.length &&
          matches !== 'searching' && (
            <div className="earlyEmpty">
              {matches === undefined ? (
                <p>
                  No matching {offline ? 'offline ' : ''}titles. Use Search text to look inside offline
                  writings.
                </p>
              ) : (
                <p>No matching passages. Try fewer words.</p>
              )}
              <button type="button" onClick={() => filter('', true)}>
                Reset search
              </button>
            </div>
          )
        )}
      </div>
    </div>
  )
}

function Reader({ work, hit, back, onRead, busy }: Actions & Reading & { back: () => void }) {
  const [sections, setSections] = useState<Sections>()
  const [index, setIndex] = useState(hit?.index ?? 0)
  const [attempt, setAttempt] = useState(0)
  const page = useRef<HTMLDivElement>(null)
  const section = sections?.[index]
  useEffect(() => {
    let live = true
    openEarlyWork(work.id)
      .then((rows) => {
        if (live) setSections(rows)
      })
      .catch(() => {
        if (live) setSections([])
      })
    return () => {
      live = false
    }
  }, [work.id, attempt])
  useLayoutEffect(() => {
    page.current?.focus({ preventScroll: true })
  }, [])
  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0
  }, [index])

  function openInChat() {
    if (!section || busy) return
    onRead({
      kind: 'Offline',
      model: 'Early Church writings',
      question: work.work + ' · ' + section.label,
      answer: section.text,
      sources: [work.title + ' · ' + section.label],
      links: [section.url],
    })
  }
  return (
    <div className="earlyWritings">
      <div className="earlyToolbar">
        <button type="button" onClick={back} aria-label={hit ? 'Back to results' : 'Back to writings'}>
          <ArrowLeft aria-hidden="true" /> {hit ? 'Results' : 'Browse'}
        </button>
        <button type="button" disabled={busy || !section} onClick={openInChat}>
          <MessageSquarePlus aria-hidden="true" /> Open in chat
        </button>
      </div>
      <div className="earlyPage" ref={page} role="region" aria-label={work.work} tabIndex={0}>
        <div className="earlyByline">{work.author}</div>
        <h3>{work.work}</h3>
        <a href={section?.url ?? work.url} target="_blank" rel="noopener noreferrer">
          {work.edition} <ExternalLink aria-hidden="true" />
        </a>
        {work.note && <p className="earlyNote">{work.note}</p>}
        {section ? (
          <>
            <h4 aria-live="polite">{section.label}</h4>
            <div className="earlyPassage" lang="en">
              {section.text}
            </div>
          </>
        ) : sections ? (
          <div className="earlyEmpty">
            <p role="alert">This text couldn’t open. Try again or follow the edition link above.</p>
            <button
              type="button"
              onClick={() => {
                setSections(undefined)
                setAttempt(attempt + 1)
              }}
            >
              Try again
            </button>
          </div>
        ) : (
          <p role="status">Opening text…</p>
        )}
      </div>
      {sections && sections.length > 1 && (
        <div className="earlyPaging" role="group" aria-label="Section navigation">
          <button
            type="button"
            aria-label="Previous section"
            disabled={!index}
            onClick={() => setIndex(index - 1)}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <label>
            <span aria-hidden="true">
              Section {index + 1} of {sections.length}
            </span>
            <ChevronDown aria-hidden="true" />
            <select
              aria-label="Choose a section"
              value={index}
              onChange={(event) => setIndex(Number(event.target.value))}
            >
              {sections.map(({ label }, i) => (
                <option key={i} value={i}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-label="Next section"
            disabled={index + 1 === sections.length}
            onClick={() => setIndex(index + 1)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
