// Two views of central Weimar: how far you can walk from any point, and a modelled day of
// people walking through the city.
import { useCallback, useEffect, useRef, useState } from 'react'
import CityScene from './components/CityScene.jsx'
import Legend from './components/Legend.jsx'
import Panel from './components/Panel.jsx'
import Timeline from './components/Timeline.jsx'
import { loadKit } from './lib/kit.js'
import { buildPeople } from './lib/people.js'
import { computeReach } from './lib/reach.js'
import { periodAt } from './lib/rhythm.js'
import { useWatchman } from './lib/useWatchman.js'

// Worded as in public/data/SOURCES.md.
const ATTRIBUTION =
  'Buildings: 3D building models LoD2 © GDI-Th (dl-de/by-2-0). Land use and pedestrian network: Egor Gaydukov, InfAU, Bauhaus-Universität Weimar. Census grid: Zensus 2022, © Statistische Ämter des Bundes und der Länder (dl-de/by-2-0).'

const HOURS_ATTRIBUTION = ' Opening hours and university buildings: © OpenStreetMap contributors (ODbL).'

const SECONDS_PER_HOUR = 5 // while playing, one hour of the day takes this long
const START_TIME = 8

export default function App() {
  const [kit, setKit] = useState(null)
  const [error, setError] = useState(null)
  const [reach, setReach] = useState(null)
  const [tab, setTab] = useState('reach')
  const [model, setModel] = useState(null)
  const [day, setDay] = useState('weekday')
  const [time, setTime] = useState(START_TIME)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const clock = useRef(START_TIME) // the exact time, read by the moving dots

  useEffect(() => {
    let cancelled = false
    loadKit(import.meta.env.BASE_URL)
      .then((k) => !cancelled && setKit(k))
      .catch((e) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [])

  const showPeople = tab === 'people'

  // Work out the walks the first time the tab opens, after its "working" note is on screen.
  useEffect(() => {
    if (!showPeople || !kit || model) return
    const id = setTimeout(() => setModel(buildPeople(kit)), 50)
    return () => clearTimeout(id)
  }, [showPeople, kit, model])

  // The running clock. The page itself only needs refreshing about ten times a second.
  const running = showPeople && !!model && playing
  useEffect(() => {
    if (!running) return
    let id
    let last = performance.now()
    let shown = last
    const tick = (now) => {
      clock.current = (clock.current + Math.min(0.1, Math.max(0, now - last) / 1000) / SECONDS_PER_HOUR) % 24
      last = now
      if (now - shown > 100) {
        shown = now
        setTime(clock.current)
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [running])

  const onTime = useCallback((t) => {
    clock.current = t
    setTime(t)
  }, [])
  const onPick = useCallback((x, y) => kit && setReach(computeReach(kit, x, y)), [kit])
  const onClear = useCallback(() => setReach(null), [])

  const watchman = useWatchman({ kit, model, active: showPeople, day, clock })

  const period = periodAt(time)
  const people = showPeople && model ? model : null

  return (
    <div className={`app ${tab}`}>
      {kit && (
        <CityScene
          kit={kit}
          reach={showPeople ? null : reach}
          onPick={showPeople ? null : onPick}
          pale={showPeople}
          people={people}
          marks={watchman.marks}
          day={day}
          period={period}
          clock={clock}
          playing={running}
          scrubTime={running ? null : time}
        />
      )}
      <Panel
        tab={tab}
        onTab={setTab}
        loading={!kit && !error}
        error={error}
        reach={reach}
        onClear={onClear}
        model={model}
        day={day}
        period={period}
        hour={Math.floor(time)}
        watchman={watchman.state}
      />
      {kit && <Legend buildings={kit.buildings.list} tab={tab} model={people} />}
      {people && (
        <Timeline
          model={people}
          day={day}
          onDay={setDay}
          time={time}
          onTime={onTime}
          period={period}
          playing={playing}
          onPlaying={setPlaying}
        />
      )}
      <p className="attribution">{ATTRIBUTION}{showPeople && HOURS_ATTRIBUTION}</p>
    </div>
  )
}
