// Connects the night watchman to the page: its clock, its visible tab and the local endpoint.
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildPlaces, createWatchman, lookAround } from './watchman.js'

// He only thinks where the local endpoint exists: `npm run dev`, not the published page.
export const CAN_THINK = import.meta.env.DEV

async function ask(facts, signal) {
  const res = await fetch('/api/watchman', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(facts),
    signal,
  })
  const answer = await res.json()
  if (!res.ok && res.status !== 429) throw new Error(answer.error)
  return answer
}

export function useWatchman({ kit, model, active, day, clock }) {
  const [state, setState] = useState(null)
  const now = useRef({ day, active })
  now.current = { day, active }

  useEffect(() => {
    if (!CAN_THINK || !kit || !model) return
    const places = buildPlaces(kit, model)
    const watchman = createWatchman({
      look: (d, hour, lamps) => lookAround(places, model, d, hour, lamps),
      ask,
      onChange: setState,
    })
    const tick = () =>
      watchman.tick({
        day: now.current.day,
        hour: Math.floor(clock.current) % 24,
        hidden: document.hidden || !now.current.active,
      })
    const id = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
      watchman.cancel()
      setState(null)
    }
  }, [kit, model, clock])

  // What the map shows, kept the same object while only his thoughts change.
  const { lamps, bubble, bell } = state ?? {}
  const marks = useMemo(() => (lamps ? { lamps, bubble, bell } : null), [lamps, bubble, bell])
  return { state, marks }
}
