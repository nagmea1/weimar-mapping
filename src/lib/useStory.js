// Runs "One night with the watchman" on the page: its clock, its frames, and the letter that
// stays for this session (this browser tab, until it is closed).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ask } from './useWatchman.js'
import { createStory } from './story.js'

const KEY = 'watchman-night'
const OPENING_TIME = 21.6 // the map behind the title
const MORNING = 7

function readNight() {
  try {
    const night = JSON.parse(sessionStorage.getItem(KEY))
    return night?.letter && night.place?.at ? night : null
  } catch {
    return null
  }
}

export function useStory({ memory, active, clock, onTime }) {
  const [state, setState] = useState({ phase: 'opening', scene: -1, entries: [], lamps: [] })
  const [night, setNight] = useState(readNight) // the finished night: one per session, never changed
  const phase = useRef('opening')
  const story = useMemo(() => {
    if (!memory) return null
    return createStory({
      memory,
      askLetter: ask,
      onChange: (s) => {
        phase.current = s.phase
        setState(s)
      },
    })
  }, [memory])

  useEffect(() => {
    if (state.phase !== 'letter' || night) return
    const finished = { mood: state.mood, letter: state.letter, place: state.place }
    setNight(finished)
    try {
      sessionStorage.setItem(KEY, JSON.stringify(finished))
    } catch {
      // private windows may refuse; then it lasts until the page is reloaded
    }
  }, [state, night])

  useEffect(() => {
    if (!active) return
    onTime(OPENING_TIME)
    if (!story) return
    let id
    let shown = 0
    const tick = (now) => {
      story.frame(now)
      const still = phase.current === 'opening' || phase.current === 'choice'
      clock.current = still ? OPENING_TIME : phase.current === 'letter' ? MORNING : story.time
      if (now - shown > 100) {
        shown = now
        onTime(clock.current)
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    const onHide = () => document.hidden && story.pause()
    document.addEventListener('visibilitychange', onHide)
    return () => {
      cancelAnimationFrame(id)
      document.removeEventListener('visibilitychange', onHide)
      story.stop()
    }
  }, [active, story, clock, onTime])

  const begin = useCallback(() => !readNight() && !night && story?.choosing(), [story, night])
  return { state, night, begin, choose: story?.choose, retry: story?.retry, ready: !!story }
}
