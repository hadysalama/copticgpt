import { useState } from 'react'
import {
  agpeyaHours,
  copticMonths,
  copticToGregorian,
  formatCoptic,
  gregorianToCoptic,
  localDay,
  normalizeDigits,
  synaxariumTopic,
  type CopticDate,
} from './offlineCalendarTools.ts'
import './offlineCalendar.css'

export function OfflineCalendar() {
  const [iso, setIso] = useState(() => localDay())
  const [date, setDate] = useState(() => gregorianToCoptic(iso))
  const [selected, setSelected] = useState(0)
  const hour = agpeyaHours[selected]
  const entry = date && iso ? synaxariumTopic(date) : undefined

  function fromGregorian(value: string) {
    setIso(value)
    setDate(gregorianToCoptic(value))
  }

  function fromCoptic(change: Partial<CopticDate>) {
    const next = { day: 0, month: 0, year: 0, ...date, ...change }
    setDate(next)
    setIso(copticToGregorian(next) ?? '')
  }

  return (
    <section className="offlineCalendar" aria-label="Calendar and prayer tools">
      <div className="calendarHeading">
        <h3>Coptic calendar</h3>
        <button type="button" onClick={() => fromGregorian(localDay())}>
          Today
        </button>
      </div>
      <label>
        Gregorian date
        <input
          type="date"
          min="0284-08-29"
          max="9999-12-31"
          value={iso}
          onChange={(event) => fromGregorian(event.target.value)}
        />
      </label>
      <div className="calendarFields" role="group" aria-label="Coptic date">
        <label>
          Day
          <input
            inputMode="numeric"
            value={date?.day || ''}
            maxLength={2}
            onChange={(event) =>
              fromCoptic({ day: Number(normalizeDigits(event.target.value).replace(/\D/g, '')) })
            }
          />
        </label>
        <label>
          Month
          <select
            value={date?.month || ''}
            onChange={(event) => fromCoptic({ month: Number(event.target.value) })}
          >
            <option value="" disabled>
              Choose
            </option>
            {copticMonths.map((month, i) => (
              <option key={month} value={i + 1}>
                {month}
              </option>
            ))}
          </select>
        </label>
        <label>
          Year AM
          <input
            inputMode="numeric"
            value={date?.year || ''}
            maxLength={4}
            onChange={(event) =>
              fromCoptic({ year: Number(normalizeDigits(event.target.value).replace(/\D/g, '')) })
            }
          />
        </label>
      </div>
      <div className="calendarResult" role="status" aria-atomic="true">
        {entry && date ? (
          <>
            <strong>{formatCoptic(date)}</strong>
            <span>Synaxarium topic · {entry.topic}</span>
            <small>Coptic Synaxarium · p. {entry.pages}</small>
          </>
        ) : date?.month === 13 && date.year && date.day > 5 && date.year % 4 !== 3 ? (
          'El-Nasi has only five days this year.'
        ) : (
          'Enter a valid date in either calendar. Coptic months 1–12 have 30 days and El-Nasi has five or six.'
        )}
      </div>
      <small>One topic per fixed date. Feast observances may vary.</small>

      <label>
        Agpeya hour
        <select value={selected} onChange={(event) => setSelected(Number(event.target.value))}>
          {agpeyaHours.map(({ name }, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <div className="calendarResult" role="status" aria-atomic="true">
        <strong>{hour.when}</strong>
        <span>{hour.theme}</span>
        <small>Related Scripture · {hour.ref}</small>
      </div>
    </section>
  )
}
