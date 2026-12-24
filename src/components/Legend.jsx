// Legend. Walking reach: one swatch per building use, with how many buildings have that use.
// People in the city: the reasons for walking and what the line thickness means.
import { useMemo } from 'react'
import { CASING_NIGHT, INK, mix, REACH_SHADES, routeStyle, USES } from '../lib/palette.js'
import { MINUTES } from '../lib/reach.js'
import { REASONS } from '../lib/rhythm.js'

export default function Legend({ buildings, tab, model, night }) {
  if (tab === 'people') return model && <PeopleLegend maxVolume={model.maxVolume} night={night} />
  return <ReachLegend buildings={buildings} />
}

function PeopleLegend({ maxVolume, night }) {
  const top = Math.floor(maxVolume / 100) * 100
  return (
    <aside className={`legend${night > 0.5 ? ' at-night' : ''}`}>
      <h2>Reason for walking</h2>
      <p className="small">one dot is one person</p>
      <ul>
        {REASONS.map((r) => (
          <li key={r.key}>
            <span className="swatch dot" style={{ background: r.color }} />
            <span className="name">{r.label}</span>
          </li>
        ))}
      </ul>
      <h2>Walks per hour</h2>
      <p className="small">average for the part of the day</p>
      <ul>
        {[top, top / 3, top / 15].map((v) => {
          const { width, color } = routeStyle(v / maxVolume, night)
          return (
            <li key={v}>
              <span className="line" style={{ height: Math.max(1, width / 2), background: color }} />
              <span className="name">{Math.round(v / 10) * 10}</span>
            </li>
          )
        })}
        <li>
          <span className="line cased" style={{ borderColor: mix(INK, CASING_NIGHT, night) }} />
          <span className="name">five busiest routes</span>
        </li>
      </ul>
      <p className="small">Trees and street lamps are illustrative, not real positions.</p>
    </aside>
  )
}

function ReachLegend({ buildings }) {
  const rows = useMemo(() => {
    const count = new Map()
    for (const b of buildings) count.set(b.use, (count.get(b.use) || 0) + 1)
    return USES.map((u) => ({ ...u, count: count.get(u.key) || 0 })).filter((u) => u.count > 0)
  }, [buildings])

  return (
    <aside className="legend">
      <h2>Building use</h2>
      <p className="small">the use with the largest floor area</p>
      <ul>
        {rows.map((u) => (
          <li key={String(u.key)}>
            <span className="swatch" style={{ background: u.color }} />
            <span className="name">{u.label}</span>
            <span className="count">{u.count.toLocaleString('en-US')}</span>
          </li>
        ))}
      </ul>
      <h2>Reached on foot</h2>
      <ul>
        {MINUTES.map((m, k) => (
          <li key={m}>
            <span className="swatch" style={{ background: REACH_SHADES[k] }} />
            <span className="name">within {m} min</span>
          </li>
        ))}
      </ul>
    </aside>
  )
}
