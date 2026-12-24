// Connects the night watchman to the page: its clock, its visible tab and the local endpoint.
import { useEffect, useMemo, useRef, useState } from 'react'
import { buildPlaces, createMemory, createWatchman, lookAround } from './watchman.js'

const NONE = []

// He only thinks where the local endpoint exists: `npm run dev`, not the published page.
export const CAN_THINK = import.meta.env.DEV

export async function ask(facts, signal) {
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

  const { places, memory } = useMemo(() => {
    if (!kit || !model) return {}
    const places = buildPlaces(kit, model)
    return { places, memory: createMemory({ look: (d, hour, lamps) => lookAround(places, model, d, hour, lamps), ask }) }
  }, [kit, model])

  useEffect(() => {
    if (!CAN_THINK || !memory) return
    const watchman = createWatchman({ memory, onChange: setState })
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
  }, [memory, clock])

  // What the map shows, kept the same object while only his thoughts change.
  const { lamps, figure, bell } = state ?? {}
  const marks = useMemo(() => ({ lamps: lamps ?? NONE, figure, bell }), [lamps, figure, bell])
  return { state, marks, places, memory }
}
