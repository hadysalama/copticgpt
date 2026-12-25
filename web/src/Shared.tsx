import { useState, useEffect } from 'react'
import { AnswerSources } from './panels.tsx'
import { readShared } from './sharing.ts'
import type { Turn } from './library.ts'

export function Shared({ hash }: { hash: string }) {
  const [turn, setTurn] = useState<Turn | null>()
  useEffect(() => {
    let active = true
    readShared(hash)
      .then((t) => {
        if (active) setTurn(t)
      })
      .catch(() => {
        if (active) setTurn(null)
      })
    return () => {
      active = false
    }
  }, [hash])
  return (
    <div className="sharedPage">
      <div className="sharedBody">
        <a href="/" className="brand">
          <img src="/cross.png" alt="" />
          CopticGPT
        </a>
        {turn ? (
          <>
            <p className="sharedLabel">Shared answer · Read only</p>
            <h1 dir="auto">{turn.question}</h1>
            <div className="prose" dir="auto">
              {turn.answer}
            </div>
            <AnswerSources turn={turn} />
            <p className="sharedNote">
              This copy came from a shared link. Anyone can edit the contents of a link. Check the sources
              before relying on it.
            </p>
          </>
        ) : (
          <p role="status">
            {turn === null
              ? 'This link is incomplete or unreadable. Ask the sender for the plain text.'
              : 'Opening shared answer…'}
          </p>
        )}
        <a href="/" className="primary new">
          Start a new chat
        </a>
      </div>
    </div>
  )
}
