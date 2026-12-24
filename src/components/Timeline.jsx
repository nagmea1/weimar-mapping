// The day at a glance: walks per hour stacked by reason, the named parts of the day, and
// the controls for day, play and time.
import { useState } from 'react'
import { DAYS, PERIODS, REASONS } from '../lib/rhythm.js'

const fmt = (n) => (Math.round(n / 10) * 10).toLocaleString('en-US')
export const clockText = (time) => {
  const minutes = Math.floor((time % 24) * 60)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}
const hourText = (h) => `${String(h % 24).padStart(2, '0')}:00`

// Night runs past midnight, so it shows as two blocks on a 0–24 axis.
const BLOCKS = PERIODS.flatMap((p, i) =>
  p.from < p.to ? [{ i, from: p.from, to: p.to }] : [{ i, from: 0, to: p.to }, { i, from: p.from, to: 24 }],
).sort((a, b) => a.from - b.from)

export default function Timeline({ model, day, onDay, time, onTime, period, playing, onPlaying }) {
  const [hover, setHover] = useState(null)
  const { hours, periods } = model.days[day]
  // one scale for both days, so weekday and weekend can be compared
  const top = Math.max(...Object.values(model.days).map((d) => d.busiest))

  const timeAt = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    return Math.min(23.99, Math.max(0, ((e.clientX - box.left) / box.width) * 24))
  }

  return (
    <section className="timeline" aria-label="Time of day">
      <div className="timeline-bar">
        <button type="button" className="play" onClick={() => onPlaying(!playing)}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <strong className="clock">{clockText(time)}</strong>
        <span className="now">
          {PERIODS[period].label} · {periods[period].level}
        </span>
        <div className="switch" role="group" aria-label="Kind of day">
          {DAYS.map((d) => (
            <button key={d.key} type="button" aria-pressed={d.key === day} onClick={() => onDay(d.key)}>
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="hours"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          onTime(timeAt(e))
        }}
        onPointerMove={(e) => {
          const t = timeAt(e)
          setHover(Math.floor(t))
          if (e.buttons & 1) onTime(t)
        }}
        onPointerLeave={() => setHover(null)}
      >
        {hours.map((h, i) => (
          <div key={i} className={`hour${i === hover ? ' hovered' : ''}`}>
            {REASONS.map((r, k) => (
              <span key={r.key} style={{ height: `${(h.byReason[k] / top) * 100}%`, background: r.color }} />
            ))}
          </div>
        ))}
        <div className="marker" style={{ left: `${(time / 24) * 100}%` }} />
        {hover !== null && (
          <div className="tip" style={{ left: `${Math.min(82, Math.max(18, ((hover + 0.5) / 24) * 100))}%` }}>
            <strong>≈ {fmt(hours[hover].walks)} walks</strong>
            <span className="tip-hour">
              {hourText(hover)}–{hourText(hover + 1)}
            </span>
            {REASONS.map((r, k) => (
              <div key={r.key}>
                <i style={{ background: r.color }} />
                <b>{fmt(hours[hover].byReason[k])}</b> {r.label}
              </div>
            ))}
          </div>
        )}
      </div>

      <input
        type="range"
        min="0"
        max="23.75"
        step="0.25"
        value={Math.min(23.75, time)}
        aria-label="Time of day"
        aria-valuetext={clockText(time)}
        onChange={(e) => onTime(Number(e.target.value))}
      />

      <div className="ticks" aria-hidden="true">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => (
          <span key={h} style={{ left: `${(h / 24) * 100}%` }}>
            {h}
          </span>
        ))}
      </div>

      <div className="periods">
        {BLOCKS.map((b) => (
          <button
            key={b.from}
            type="button"
            style={{ flex: b.to - b.from }}
            aria-pressed={b.i === period}
            title={`${PERIODS[b.i].label}: ${periods[b.i].level}`}
            onClick={() => onTime(b.from)}
          >
            <span>{PERIODS[b.i].label}</span>
            <em>{periods[b.i].level}</em>
          </button>
        ))}
      </div>
    </section>
  )
}
