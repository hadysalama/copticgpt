import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { BookOpen, ChevronRight, FileUp, Trash2, X } from 'lucide-react'
import {
  bookTurn,
  cancelImport,
  clearBooks,
  importBooks,
  searchBooks,
  usePrivateBooks,
} from './privateBooks.ts'
import { SemanticSettings } from './SemanticSettings.tsx'
import { semanticStatus, watchSemantic } from './semantic.ts'
import { modelSize } from './offlineCatalog.ts'
import { bibleLanguage, findReference } from './offlineStudy.ts'
import { offlineCommentaries } from './offlineFathers.ts'
import type { LibraryOffer } from './mobileFiles.ts'
import type { Turn } from './library.ts'
import './privateLibrary.css'

type LibraryProps = {
  onRead: (turn: Turn) => void
  busy: boolean
  initialQuery?: string
  incoming?: LibraryOffer
  onDecision?: (accepted: boolean) => void
}

export function RelatedBookPages({ question, open }: { question: string; open: (ref: string) => void }) {
  const { info } = usePrivateBooks()
  const [reference, setReference] = useState<{ ref: string; query: string }>()
  useEffect(() => {
    let current = true
    setReference(undefined)
    if (info)
      void (async () => {
        const found = await findReference(question, bibleLanguage(question))
        if (!found || !current) return
        const { fathers, modern } = await offlineCommentaries(question, found.ref)
        if (current && (fathers.length || modern.length))
          setReference({ ref: found.ref, query: modern.length ? question : found.ref })
      })().catch(() => {})
    return () => {
      current = false
    }
  }, [info?.id, question])
  if (!reference || !info) return null
  return (
    <button type="button" className="row" onClick={() => open(reference.query)}>
      <BookOpen /> Search my books for {reference.ref} <ChevronRight />
    </button>
  )
}

export function PrivateLibrary({ onRead, busy, initialQuery = '', incoming, onDecision }: LibraryProps) {
  const { info, state, progress, message } = usePrivateBooks()
  const encoder = useSyncExternalStore(watchSemantic, semanticStatus)
  const fileInput = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [query, setQuery] = useState(initialQuery)
  const [result, setResult] = useState<Awaited<ReturnType<typeof searchBooks>>>()
  const [notice, setNotice] = useState('')
  const [meaning, setMeaning] = useState(true)
  const [searching, setSearching] = useState(false)
  const [removing, setRemoving] = useState(false)
  const blocked = state !== 'idle' || searching || busy
  const reset = () => {
    pending.current?.abort()
    pending.current = null
    setNotice('')
    setResult(undefined)
    setSearching(false)
  }
  async function search() {
    reset()
    if (!query.trim()) return
    const controller = new AbortController()
    pending.current = controller
    setSearching(true)
    try {
      const found = await searchBooks(query.trim(), controller.signal, meaning)
      if (controller.signal.aborted) return
      setResult(found)
      setNotice(
        found.notice ??
          (!found.matches.length
            ? 'No matches. Try another word or phrase.'
            : found.byMeaning
              ? 'Related passages and keyword matches'
              : 'Keyword matches'),
      )
    } catch (e) {
      if (!controller.signal.aborted)
        setNotice(e instanceof Error ? e.message : 'Please try the search again.')
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setSearching(false)
      }
    }
  }
  useEffect(() => {
    if (initialQuery) void search()
    return () => pending.current?.abort()
  }, [initialQuery])
  if (incoming && onDecision)
    return (
      <section className="myBooks" aria-label="Open library">
        <p>
          <strong>
            <bdi>{incoming.name}</bdi>
          </strong>{' '}
          · {modelSize(incoming.size)}
        </p>
        <p>
          {info
            ? 'Your current library will stay available until the new file passes verification.'
            : 'This file will be checked and stored on this device.'}
        </p>
        <button
          type="button"
          className="row"
          disabled={blocked}
          onClick={() => {
            reset()
            void importBooks(incoming)
            onDecision(true)
          }}
        >
          <FileUp />
          {info ? 'Replace my offline library' : 'Import on this device'}
        </button>
        <button type="button" className="row" onClick={() => onDecision(false)}>
          <X />
          Cancel
        </button>
      </section>
    )
  return (
    <section className="myBooks" aria-label="Imported books">
      {info ? (
        <>
          <p>
            <strong>{info.titles.toLocaleString('en-US')} titles</strong> ·{' '}
            {info.passages.toLocaleString('en-US')} passages · {modelSize(info.bytes)} on this device
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void search()
            }}
          >
            <div className="passageField">
              <input
                value={query}
                aria-label="Search my offline books"
                placeholder="A phrase or Bible verse"
                maxLength={250}
                autoCapitalize="off"
                autoComplete="off"
                dir="auto"
                onChange={(e) => {
                  reset()
                  setQuery(e.target.value)
                }}
              />
              {searching ? (
                <button type="button" onClick={reset}>
                  Stop
                </button>
              ) : (
                <button type="submit" disabled={!query.trim() || blocked}>
                  Search
                </button>
              )}
            </div>
            {info.semantic && encoder.ready && (
              <label className="meaningToggle">
                <input
                  type="checkbox"
                  checked={meaning}
                  onChange={(e) => {
                    reset()
                    setMeaning(e.target.checked)
                  }}
                />{' '}
                Include matches by meaning
              </label>
            )}
          </form>
          {(searching || notice) && <p role="status">{searching ? 'Searching on this device…' : notice}</p>}
          {!!result?.matches.length && (
            <div className="myBookAnswers">
              {result.matches.map((m) => (
                <details key={m.source}>
                  <summary dir="auto">{m.source}</summary>
                  <p dir="auto">{m.passage}</p>
                  <button
                    className="offlineAction"
                    type="button"
                    disabled={busy}
                    onClick={() => onRead(bookTurn(query, [m], result.byMeaning))}
                  >
                    Open passage in offline chat <ChevronRight size={16} />
                  </button>
                </details>
              ))}
              <button
                className="offlineAction"
                type="button"
                disabled={busy}
                onClick={() => onRead(bookTurn(query, result.matches, result.byMeaning))}
              >
                Open all matches in offline chat <ChevronRight size={16} />
              </button>
            </div>
          )}
          <p>
            Search “1 John 5:16” for pages from the Church Fathers. In chat, try “Search my books for mercy”
            or, with a local model, “Ask my books about mercy”.
          </p>
          {info.semantic && <SemanticSettings />}
        </>
      ) : (
        <p>
          Choose a private Epignosis library file to search your books without a connection. The file and
          searches stay on this device.
        </p>
      )}
      {state === 'installing' ? (
        <>
          <div className="offlineMeter">
            <progress aria-label="Library import" value={progress} max={1} />
            <span>{Math.floor(progress * 100)}%</span>
            <button className="icon" type="button" aria-label="Cancel library import" onClick={cancelImport}>
              <X />
            </button>
          </div>
          <p role="status">Preparing books. Keep this window open.</p>
        </>
      ) : (
        <>
          {message && <p role="status">{message}</p>}
          <input
            hidden
            ref={fileInput}
            type="file"
            aria-label="Private Epignosis file"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) {
                reset()
                setRemoving(false)
                void importBooks(file)
              }
            }}
          />
          <button type="button" className="row" disabled={blocked} onClick={() => fileInput.current?.click()}>
            <FileUp />
            {info ? 'Replace library from Files' : 'Import library from Files'}
          </button>
          <small>
            .e5pack includes multilingual search. A .jsonl.gz file supports keyword search. Only open a
            library from a trusted source.
          </small>
          {info &&
            (removing ? (
              <div>
                <p>
                  This removes your imported books and index. Saved chats and the original file stay on this
                  device.
                </p>
                <button
                  className="row danger"
                  type="button"
                  disabled={blocked}
                  onClick={() => {
                    reset()
                    setRemoving(false)
                    void clearBooks()
                  }}
                >
                  <Trash2 />
                  Remove imported books
                </button>
                <button className="row" type="button" onClick={() => setRemoving(false)}>
                  Keep books
                </button>
              </div>
            ) : (
              <button
                className="row danger"
                type="button"
                disabled={blocked}
                onClick={() => setRemoving(true)}
              >
                <Trash2 />
                Remove library
              </button>
            ))}
        </>
      )}
    </section>
  )
}
export function BooksSection(props: { onRead: (turn: Turn) => void; busy: boolean }) {
  const [mounted, setMounted] = useState(false)
  return (
    <details
      className="offlineSection"
      onToggle={(e) => {
        if (e.currentTarget.open) setMounted(true)
      }}
    >
      <summary>
        My offline books <BookOpen aria-hidden size={16} />
      </summary>
      {mounted && <PrivateLibrary {...props} />}
    </details>
  )
}
