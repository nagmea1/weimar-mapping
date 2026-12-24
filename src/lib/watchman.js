// The night watchman: which places he knows, what he notices, when he thinks and what he
// remembers. The thinking itself happens in dev/watchman.js, on localhost only.
import { boundsOf } from './geometry.js'
import { nearPlot } from './people.js'
import { periodAt } from './rhythm.js'

const PLACE_GAP_M = 80 // of two places closer than this, only the larger one counts
const NIGHT_FROM = 19
const NIGHT_TO = 7 // morning: the lamps go out and he may ring the bell again
export const THINK_GAP_MS = 10_200 // a little over the 10 s that the endpoint enforces
const IDLE_MS = 120_000
const BUBBLE_MS = 8_000
const MEMORY = 5
export const LAMPS = 4 // all he carries for one night

const KINDS = { square: 'square', recreation: 'park' }
const DIRECTIONS = ['east', 'north-east', 'north', 'north-west', 'west', 'south-west', 'south', 'south-east']

export const isNight = (hour) => hour >= NIGHT_FROM || hour < NIGHT_TO

// Squares and parks with a street at their edge. The data has no names, so each is called
// by its distance and direction from the centre of the map.
export function buildPlaces(kit, { net }) {
  const places = []
  const names = new Set()
  const plots = kit.plots.filter((p) => KINDS[p.landuse]).sort((a, b) => b.area - a.area)
  for (const plot of plots) {
    const nodes = net.walkableNodes.filter((i) => nearPlot(net.nodes[i], plot))
    if (!nodes.length) continue
    const [x0, y0, x1, y1] = boundsOf(plot.rings[0])
    const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2]
    // the street node nearest the middle: always at the place, whatever its shape
    const off = (i) => Math.hypot(net.nodes[i].x - mx, net.nodes[i].y - my)
    const { x, y } = net.nodes[nodes.reduce((a, b) => (off(b) < off(a) ? b : a))]
    const metres = Math.round(Math.hypot(x, y) / 10) * 10
    const direction = DIRECTIONS[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8]
    const name = `the ${KINDS[plot.landuse]} ${metres < 50 ? 'at the centre' : `${metres} m ${direction} of the centre`}`
    if (names.has(name) || places.some((p) => Math.hypot(p.at[0] - x, p.at[1] - y) < PLACE_GAP_M)) continue
    names.add(name)
    places.push({ name, at: [x, y], edges: [...new Set(nodes.flatMap((i) => net.adjacency[i]))] })
  }
  return places
}

// The 3 busiest and 3 emptiest places at this hour, by walks per hour on the busiest street
// that touches them. Places where a lamp already burns no longer worry him.
export function lookAround(places, model, day, hour, lamps) {
  const { volume, walks } = model.days[day].periods[periodAt(hour)]
  const share = walks > 0 ? model.days[day].hours[hour].walks / walks : 0
  const use = new Map(places.map((p) => [p, Math.max(...p.edges.map((k) => volume[k]))]))
  const sorted = [...places].sort((a, b) => use.get(b) - use.get(a))
  const seen = (p) => ({ name: p.name, at: p.at, walks: Math.round(use.get(p) * share) })
  const busiest = sorted.slice(0, 3)
  const dark = sorted.filter((p) => !busiest.includes(p) && !lamps.some((l) => l.name === p.name))
  return { busiest: busiest.map(seen), emptiest: dark.slice(-3).reverse().map(seen) }
}

// Walks per hour, as exactly as a model deserves: to the nearest 10.
const round = (walks) => (walks < 10 ? walks : Math.round(walks / 10) * 10)
export const about = (walks) => (walks < 10 ? 'under 10' : String(round(walks)))

// What is different since his last look, in words. A few people more or less is no change.
function changeSince(before, hour, busiest) {
  if (!before) return 'this is your first look'
  const [was, is] = [before.walks, busiest[0].walks]
  const from = `the busiest place went from ${about(was)} to ${about(is)} walks per hour since ${before.hour}:00`
  if (about(was) === about(is) || Math.abs(is - was) < Math.max(5, 0.25 * was)) return `nothing really changed (${from})`
  return `the city got ${is > was ? 'busier' : 'quieter'}: ${from}`
}

const POSES = { light_lamp: 'lamp', complain: 'grumble', ring_bell: 'bell', do_nothing: 'crossed' }
const CENTRE = [0, 0]

// What he remembers of tonight. `look(day, hour, lamps)` says what he sees and
// `ask(facts, signal)` gets an answer. The story and the analysis view share one memory.
export function createMemory({ look, ask }) {
  let log = [] // newest first
  let lamps = []
  let rung = false
  let night = 0 // counts up whenever a night ends
  let before = null // how busy it was when he last looked
  let at = CENTRE // where he stands
  let count = 0
  return {
    get log() {
      return log
    },
    get lamps() {
      return lamps
    },
    endNight() {
      night++
      rung = false
      lamps = []
    },
    forgetCrowd() {
      before = null
    },
    reset() {
      this.endNight()
      before = null
      log = []
      at = CENTRE
    },
    // One thought. Gives { entry }, { retryMs } if it is too early, or { late } if the night
    // ended meanwhile. Nothing is remembered if `signal` was aborted.
    async decide({ day, hour, mood = 'quiet' }, signal) {
      const thisNight = night
      const { busiest, emptiest } = look(day, hour, lamps)
      const actions = ['complain', 'do_nothing']
      const lampsLeft = LAMPS - lamps.length
      if (isNight(hour) && lampsLeft > 0) actions.push('light_lamp')
      if (isNight(hour) && !rung) actions.push('ring_bell')
      const plain = (list) => list.map(({ name, walks }) => ({ name, walks: round(walks) }))
      const answer = await ask(
        {
          day,
          hour,
          mood,
          busiest: plain(busiest),
          emptiest: plain(emptiest),
          actions,
          lampsLeft,
          change: changeSince(before, hour, busiest),
          last: log.map((e) => ({ hour: e.hour, action: e.action, place: e.place, speech: e.speech ?? '', reason: e.reason })).reverse(),
        },
        signal,
      )
      if (signal.aborted) return { aborted: true }
      if (answer.retryMs) return answer
      const { action, place, speech, reason } = answer
      // Morning came while he was thinking: too late for a lamp or the bell.
      if (night !== thisNight && (action === 'light_lamp' || action === 'ring_bell')) return { late: true }
      before = { hour, walks: busiest[0].walks }
      if (action === 'light_lamp') lamps = [...lamps, emptiest.find((p) => p.name === place)]
      if (action === 'ring_bell') rung = true
      if (action === 'ring_bell') at = CENTRE
      else if (place) at = [...busiest, ...emptiest].find((p) => p.name === place).at
      const entry = { id: ++count, day, hour, busiest, emptiest, action, place, speech, reason, pose: POSES[action], at, lampsLeft: LAMPS - lamps.length }
      log = [entry, ...log].slice(0, MEMORY)
      return { entry }
    },
  }
}

// His clock in the analysis view. Call tick() about once a second.
export function createWatchman({ memory, onChange, now = Date.now }) {
  let state = { log: [], lamps: [], figure: null, speaking: false, bell: null, thinking: false, error: null }
  let due = true
  let started = -Infinity
  let blockedUntil = -Infinity
  let quietAt = 0 // when his speech bubble goes away
  let current = null // the thought in progress
  let last = null
  const set = (change) => onChange((state = { ...state, ...change }))

  function cancel() {
    if (!current) return
    current.abort()
    current = null
    due = true
    set({ thinking: false })
  }

  function endNight() {
    memory.endNight()
    if (state.lamps.length || state.bell) set({ lamps: [], bell: null })
  }

  async function think(day, hour) {
    const stop = (current = new AbortController())
    due = false
    started = now()
    set({ thinking: true })
    let result
    try {
      result = await memory.decide({ day, hour }, stop.signal)
    } catch (e) {
      if (current !== stop) return
      current = null
      blockedUntil = now() + IDLE_MS
      due = true
      return set({ thinking: false, error: e.message })
    }
    if (current !== stop) return // cancelled meanwhile
    current = null
    const { entry, retryMs } = result
    if (!entry) {
      if (retryMs) blockedUntil = now() + retryMs
      due = true
      return set({ thinking: false })
    }
    quietAt = now() + BUBBLE_MS
    set({
      thinking: false,
      error: null,
      log: memory.log,
      lamps: memory.lamps,
      figure: entry,
      speaking: true,
      ...(entry.action === 'ring_bell' && { bell: { id: entry.id } }),
    })
  }

  return {
    tick({ day, hour, hidden }) {
      if (state.speaking && now() >= quietAt) set({ speaking: false })
      if (last && (last.day !== day || last.hour !== hour)) {
        due = true
        const skippedDay = last.hour < NIGHT_TO && hour >= NIGHT_FROM
        if (last.day !== day) memory.forgetCrowd()
        if (last.day !== day || !isNight(hour) || skippedDay) endNight()
      }
      last = { day, hour }
      if (hidden) return cancel()
      if (current || now() < started + THINK_GAP_MS || now() < blockedUntil) return
      if (due || now() >= started + IDLE_MS) think(day, hour)
    },
    cancel,
  }
}
