import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, BookOpen, ChevronRight } from 'lucide-react'
import {
  bibleEditions,
  lookupBible,
  searchBible,
  type BibleLanguage,
  type BibleVerse,
} from './offlineBible.ts'
import { scriptureTurn, fathersTurn } from './offlineStudy.ts'
import { orthodoxyGuides, orthodoxyReadings } from './orthodoxyGuides.ts'
import type { Turn } from './library.ts'
import './offline-tools.css'

function VerseList({ verses, practice = false }: { verses: BibleVerse[]; practice?: boolean }) {
  return (
    <div className="verseList">
      {verses.map((v) => (
        <p key={v.language + v.reference} lang={v.language} dir={v.language === 'ar' ? 'rtl' : 'ltr'}>
          <strong>{v.reference}</strong>
          {practice
            ? v.text.replace(/[\p{L}\p{M}]+/gu, (word: string, pos: number) =>
                word.length >= 4 && pos % 3 !== 1 ? '____' : word,
              )
            : v.text}
        </p>
      ))}
    </div>
  )
}

function Edition({ language, set }: { language: BibleLanguage; set: (value: BibleLanguage) => void }) {
  return (
    <div className="editionChoice" role="group" aria-label="Bible edition">
      {(['en', 'ar'] as const).map((code) => (
        <button type="button" key={code} aria-pressed={language === code} onClick={() => set(code)}>
          {code === 'en' ? 'English' : 'العربية'}
        </button>
      ))}
    </div>
  )
}

export function GuidePassage({ turn }: { turn: Turn }) {
  if (turn.kind !== 'Guide' && turn.kind !== 'Offline') return null
  const guide = orthodoxyGuides.find((g) => turn.sources[0] === g.source && turn.answer === g.answer)
  const passage = guide && orthodoxyReadings.get(guide.id)
  return passage ? <Reading key={passage} reference={passage} /> : null
}
function Reading({ reference }: { reference: string }) {
  const [language, setLanguage] = useState<BibleLanguage>('en')
  const [expanded, setExpanded] = useState(false)
  const [verses, setVerses] = useState<BibleVerse[]>()
  useEffect(() => {
    if (!expanded) return
    let live = true
    setVerses(undefined)
    lookupBible(reference, language)
      .then((rows) => {
        if (live) setVerses(rows)
      })
      .catch(() => {
        if (live) setVerses([])
      })
    return () => {
      live = false
    }
  }, [expanded, language, reference])
  return (
    <details className="offlineSection guideReading" onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>Read {reference}</summary>
      <Edition language={language} set={setLanguage} />
      {verses?.length ? (
        <VerseList verses={verses} />
      ) : (
        <p role="status">{verses ? 'This passage is unavailable in this edition.' : 'Opening passage…'}</p>
      )}
      <small>{bibleEditions[language]}</small>
    </details>
  )
}

type Task = 'passage' | 'words' | 'parallel' | 'fathers'
const tasks: Record<Task, string> = {
  passage: 'Read a passage',
  words: 'Find verses by keyword',
  parallel: 'Compare English and Arabic',
  fathers: 'Look up Church Fathers',
}
export function OfflineScripture({ onRead, busy }: { onRead: (turn: Turn) => void; busy: boolean }) {
  const [task, setTask] = useState<Task>('passage')
  const [reference, setReference] = useState('1 John 5:16')
  const [words, setWords] = useState('')
  const [language, setLanguage] = useState<BibleLanguage>('en')
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(false)
  const [turn, setTurn] = useState<Turn>()
  const [verses, setVerses] = useState<BibleVerse[]>([])
  const [practice, setPractice] = useState(false)
  const ticket = useRef(0)
  const term = (task === 'words' ? words : reference).trim()
  function clear() {
    ticket.current++
    setTurn(undefined)
    setVerses([])
    setPractice(false)
    setStatus('')
    setPending(false)
  }
  async function open() {
    clear()
    if (!term) return
    setPending(true)
    const token = ticket.current
    try {
      const ar = language === 'ar'
      const question =
        task === 'words'
          ? (ar ? 'ابحث في الكتاب المقدس عن ' : 'Search the Bible for ') + term
          : task === 'fathers'
            ? (ar ? 'تفسير الآباء ' : 'Fathers on ') + term
            : task === 'parallel'
              ? 'Compare ' + term + ' in English and Arabic'
              : term
      if (task === 'fathers') {
        const result = await fathersTurn(question, term)
        if (ticket.current === token) {
          if (result.sources.length) setTurn(result)
          else setStatus(result.answer)
        }
        return
      }
      let results: BibleVerse[] = []
      let notice = ''
      if (task === 'parallel') {
        const [en, ar] = await Promise.all([lookupBible(term, 'en'), lookupBible(term, 'ar')])
        const right = new Map(ar.map((v) => [v.verse, v]))
        results = en.flatMap((v) => (right.has(v.verse) ? [v, right.get(v.verse)!] : [v]))
        const english = new Set(en.map((v) => v.verse))
        results.push(...ar.filter((v) => !english.has(v.verse)))
        if (!ar.length || !en.length)
          notice = 'Only one edition contains this reference. Check the book and verse numbering.'
        else notice = 'Matched by chapter and verse number. Psalm numbering and verse divisions can differ.'
      } else if (task === 'words') {
        results = await searchBible(term, language, 21)
        if (results.length > 20) {
          results = results.slice(0, 20)
          notice = 'First 20 matches. Add another word to narrow your search.'
        }
      } else results = await lookupBible(term, language)
      if (ticket.current !== token) return
      if (!results.length) {
        setStatus(
          task === 'words'
            ? 'No matching verses. Try fewer words.'
            : 'Check the book, chapter and verse. Try “John 1:1–5” or “Psalm 23”.',
        )
        return
      }
      setVerses(results)
      const answer = scriptureTurn(question, results)
      if (notice) answer.answer += '\n\n' + notice
      setTurn(answer)
      setStatus(notice)
    } catch {
      if (ticket.current === token)
        setStatus('Reopen the app while connected to finish saving the offline texts.')
    } finally {
      if (ticket.current === token) setPending(false)
    }
  }
  return (
    <section className="offlineScripture" aria-label="Bible and Church Fathers">
      <h3>
        <BookOpen /> Bible and Church Fathers
      </h3>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void open()
        }}
      >
        <select
          value={task}
          aria-label="Bible tool"
          onChange={(e) => {
            clear()
            setTask(e.target.value as Task)
          }}
        >
          {Object.entries(tasks).map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
        {task !== 'parallel' && (
          <Edition
            language={language}
            set={(code) => {
              clear()
              setLanguage(code)
            }}
          />
        )}
        <div className="passageField">
          <input
            aria-label={task === 'words' ? 'Bible keywords' : 'Passage reference'}
            dir="auto"
            maxLength={160}
            autoCapitalize="off"
            value={task === 'words' ? words : reference}
            onChange={(e) => {
              clear()
              ;(task === 'words' ? setWords : setReference)(e.target.value)
            }}
            placeholder={task === 'words' ? (language === 'ar' ? 'سلام' : 'love one another') : '1 John 5:16'}
          />
          <button type="submit" disabled={!term || pending}>
            {task === 'words' ? 'Search' : task === 'fathers' ? 'Find' : 'Read'}
          </button>
        </div>
        <small>
          {task === 'fathers'
            ? 'Read the references offline. Source links open online.'
            : task === 'parallel'
              ? 'World English Bible and Arabic Van Dyck'
              : bibleEditions[language]}
        </small>
      </form>
      {(status || pending) && <p role="status">{pending ? 'Looking up…' : status}</p>}
      {turn && (
        <>
          {verses.length > 0 ? (
            <VerseList verses={verses} practice={practice} />
          ) : (
            <div className="verseList">
              <p dir="auto" style={{ whiteSpace: 'pre-wrap' }}>
                {turn.answer}
              </p>
              <ol>
                {turn.sources.map((title, i) => (
                  <li key={i}>
                    {turn.links?.[i] ? (
                      <a href={turn.links[i]!} target="_blank" rel="noreferrer">
                        {title} <ArrowUpRight size={14} />
                      </a>
                    ) : (
                      title
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}
          <div className="passageActions">
            {verses.length > 0 && (
              <button
                type="button"
                className="offlineAction"
                aria-pressed={practice}
                onClick={() => setPractice((p) => !p)}
              >
                {practice ? 'Reveal words' : 'Practice from memory'}
              </button>
            )}
            <button type="button" className="offlineAction" disabled={busy} onClick={() => onRead(turn)}>
              Open in offline chat <ChevronRight size={16} />
            </button>
          </div>
        </>
      )}
    </section>
  )
}
