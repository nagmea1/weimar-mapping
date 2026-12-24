// Central Weimar: a short story about the night watchman, and behind it two views to explore:
// how far you can walk from any point, and a modelled day of people walking through the city.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CityScene from './components/CityScene.jsx'
import Legend from './components/Legend.jsx'
import Panel from './components/Panel.jsx'
import Story from './components/Story.jsx'
import Timeline from './components/Timeline.jsx'
import WatchmanFigure from './components/WatchmanFigure.jsx'
import { linesAt, nightAt } from './lib/daylight.js'
import { loadKit } from './lib/kit.js'
import { buildPeople } from './lib/people.js'
import { computeReach } from './lib/reach.js'
import { periodAt } from './lib/rhythm.js'
import { DAY as STORY_DAY } from './lib/story.js'
import { useStory } from './lib/useStory.js'
import { useWatchman } from './lib/useWatchman.js'

// Worded as in public/data/SOURCES.md.
const ATTRIBUTION =
  'Buildings: 3D building models LoD2 © GDI-Th (dl-de/by-2-0). Land use and pedestrian network: Egor Gaydukov, InfAU, Bauhaus-Universität Weimar. Census grid: Zensus 2022, © Statistische Ämter des Bundes und der Länder (dl-de/by-2-0).'

const HOURS_ATTRIBUTION = ' Opening hours and university buildings: © OpenStreetMap contributors (ODbL).'

const SECONDS_PER_HOUR = 5 // while playing, one hour of the day takes this long
const START_TIME = 8

const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Where the story's camera looks: over the whole city, or at the place he chose.
function pilotFor({ phase, next, entry, place, scene }, night) {
  if (phase === 'opening' || phase === 'choice') return { key: 'opening', at: [-60, -60], distance: 2150, turn: 24, height: 27 }
  if (phase === 'letter' || phase === 'dawn') {
    const at = (place ?? next?.place ?? night?.place).at
    return { key: 'morning', at, distance: 780, turn: -20, height: 34 }
  }
  const e = next ?? entry
  if (!e) return { key: 'evening', at: [0, 60], distance: 1900, turn: 12, height: 33 }
  const wide = e.action === 'ring_bell'
  const turn = [28, -24, 14, -34, 20][(e.id - 1) % 5]
  return { key: `scene ${e.id}`, at: e.at, distance: wide ? 1750 : 600, turn, height: wide ? 38 : 33 }
}

export default function App() {
  const [kit, setKit] = useState(null)
  const [error, setError] = useState(null)
  const [reach, setReach] = useState(null)
  const [view, setView] = useState('story') // 'story' or 'data'
  const [tab, setTab] = useState('people')
  const [model, setModel] = useState(null)
  const [day, setDay] = useState('weekday')
  const [time, setTime] = useState(START_TIME)
  const [playing, setPlaying] = useState(!REDUCED)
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
  const telling = view === 'story'
  const running = !telling && showPeople && !!model && playing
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

  const watchman = useWatchman({ kit, model, active: showPeople && !telling, day, clock })

  const story = useStory({ memory: watchman.memory, active: telling, clock, onTime })
  const onExplore = useCallback(() => {
    setView('data')
    setTab('people')
    onTime(START_TIME)
  }, [onTime])
  const onStory = useCallback(() => {
    setTab('people')
    setView('story')
  }, [])
  const told = story.state
  const storyMarks = useMemo(
    () => ({ lamps: told.lamps, figure: told.entry ?? null, bell: told.entry?.action === 'ring_bell' ? { id: `story ${told.entry.id}` } : null }),
    [told.lamps, told.entry],
  )
  const marks = telling ? storyMarks : watchman.marks
  const figure = telling ? told.entry : watchman.state?.figure
  const overlay = useRef(null) // the drawn watchman

  const period = periodAt(time)
  const hour = Math.floor(time) % 24
  const people = showPeople && model ? model : null

  return (
    <div className={`app ${tab}${telling ? ' telling' : ''}`}>
      {kit && (
        <CityScene
          kit={kit}
          reach={showPeople ? null : reach}
          onPick={showPeople ? null : onPick}
          pale={showPeople}
          people={people}
          places={watchman.places}
          marks={marks}
          mood={telling ? told.mood : null}
          guard={story.night?.place}
          pilot={telling ? pilotFor(told, story.night) : null}
          shift={!people ? null : !telling ? 'timeline' : told.entry || told.next || told.phase === 'letter' ? 'card' : null}
          overlay={overlay}
          hour={hour}
          day={telling ? STORY_DAY : day}
          period={period}
          clock={clock}
          playing={telling ? !REDUCED : running}
          scrubTime={telling ? (REDUCED ? time : null) : running ? null : time}
        />
      )}
      {people && <WatchmanFigure ref={overlay} figure={figure} large={telling} speech={!telling && watchman.state?.speaking && figure?.speech} />}
      {telling && (
        <Story
          state={told}
          night={story.night}
          ready={story.ready}
          onBegin={story.begin}
          onChoose={story.choose}
          onRetry={story.retry}
          onExplore={onExplore}
        />
      )}
      {!telling && (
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
          hour={hour}
          watchman={watchman.state}
          guarded={story.night?.place}
          onStory={onStory}
        />
      )}
      {kit && !telling && <Legend buildings={kit.buildings.list} tab={tab} model={people} night={Math.round(linesAt(nightAt(time)) * 10) / 10} />}
      {people && !telling && (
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
