// "One night with the watchman": five scenes and a letter, in about a minute. He may only
// think every 10 seconds, so while you read one scene he already thinks about the next.
// frame() moves the story on; it only counts time while the page is visible.
import { THINK_GAP_MS } from './watchman.js'

const START = 19
export const SCENES = [20, 22, 24, 27, 29] // hours, running past midnight
const MORNING = 31
const TRAVEL_MS = 2600
const DAWN_MS = 3200
const MIN_SCENE_MS = 6500
export const DAY = 'weekday' // the same crowd on every kind of night

const smooth = (t) => t * t * (3 - 2 * t)
const START_STATE = { phase: 'opening', mood: null, scene: -1, entry: null, next: null, entries: [], lamps: [], letter: null, place: null, error: null }

export function createStory({ memory, askLetter, onChange, now = Date.now }) {
  let state = START_STATE
  let time = START
  let run = 0 // milliseconds the story has been running and visible
  let since = 0 // when this phase began, on that clock
  let lastFrame = null
  let ready = [] // thoughts by scene; the sixth is the letter
  let lampsBy = [] // the lamps burning in each scene
  let started = -Infinity // real time of the last thought: the 10 seconds always hold
  let blockedUntil = -Infinity
  let current = null
  const set = (change) => onChange((state = { ...state, ...change }))
  const go = (phase, change = {}) => {
    since = run
    set({ ...change, phase })
  }

  function pause() {
    current?.abort()
    current = null
  }

  async function think() {
    const stop = (current = new AbortController())
    started = now()
    const k = ready.length
    try {
      let result
      if (k < SCENES.length) {
        result = await memory.decide({ day: DAY, hour: SCENES[k] % 24, mood: state.mood }, stop.signal)
      } else {
        // the places he acted at, or saw as the emptiest
        const seen = new Map()
        for (const e of ready) if (e.place) seen.set(e.place, e.at)
        for (const e of [...ready].reverse()) for (const p of e.emptiest) if (seen.size < 6) seen.set(p.name, p.at)
        const log = ready.map(({ hour, action, place, speech, reason }) => ({ hour, action, place, speech, reason }))
        result = await askLetter({ letter: true, mood: state.mood, log, places: [...seen.keys()] }, stop.signal)
        if (result.letter) result = { entry: { letter: result.letter, place: { name: result.place, at: seen.get(result.place) } } }
      }
      if (current !== stop) return // paused or stopped meanwhile: he thinks again later
      current = null
      if (result.entry) {
        ready.push(result.entry)
        lampsBy.push(memory.lamps)
      } else if (result.retryMs) blockedUntil = now() + result.retryMs
    } catch (e) {
      if (current !== stop) return
      current = null
      go('error', { error: e.message, resume: state.phase })
    }
  }

  // He thinks about the first scene at once, and about each later one while the scene before it is shown.
  const mayThink = () => ready.length <= SCENES.length && ready.length <= state.scene + 1 && (ready.length === 0 || state.phase === 'scene')

  return {
    get time() {
      return time % 24
    },
    choosing: () => go('choice'),
    choose(mood) {
      memory.reset()
      ready = []
      lampsBy = []
      time = START
      go('waiting', { ...START_STATE, mood })
    },
    retry() {
      go(state.resume, { error: null })
    },
    pause,
    stop() {
      pause()
      if (state.phase !== 'letter') memory.reset() // he remembers a finished night
      ready = []
      time = START
      go('opening', START_STATE)
    },
    frame(stamp) {
      const dt = lastFrame === null ? 0 : Math.min(100, Math.max(0, stamp - lastFrame))
      lastFrame = stamp
      const { phase, scene } = state
      if (['opening', 'choice', 'letter', 'error'].includes(phase)) return
      run += dt
      const spent = run - since
      if (!current && mayThink() && now() >= started + THINK_GAP_MS && now() >= blockedUntil) think()

      if (phase === 'waiting') {
        time = START + 0.6 * (1 - Math.exp(-spent / 3000)) // evening comes while he puts on his hat
        if (ready[0]) go('travel', { next: ready[0], from: time })
      } else if (phase === 'travel') {
        const to = SCENES[scene + 1]
        time = state.from + (to - state.from) * smooth(Math.min(1, spent / TRAVEL_MS))
        if (spent >= TRAVEL_MS) {
          const entry = ready[scene + 1]
          go('scene', { scene: scene + 1, entry, next: null, entries: [...state.entries, entry], lamps: lampsBy[scene + 1] })
        }
      } else if (phase === 'scene' && spent >= MIN_SCENE_MS && ready[scene + 1]) {
        const last = scene === SCENES.length - 1
        go(last ? 'dawn' : 'travel', { next: ready[scene + 1], from: time, entry: null })
      } else if (phase === 'dawn') {
        time = state.from + (MORNING - state.from) * smooth(Math.min(1, spent / DAWN_MS))
        if (spent >= DAWN_MS) {
          memory.endNight()
          const { letter, place } = ready[SCENES.length]
          go('letter', { letter, place, next: null, lamps: [] })
        }
      }
    },
  }
}
