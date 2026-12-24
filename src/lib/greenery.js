// Where the trees and street lamps stand. ILLUSTRATIVE: the city kit has neither, so these
// are made up, at the same spots on every visit. Trees stand in green areas, clear of every
// street and building. Lamps stand beside busier streets and at the watchman's places.
import { insideRings } from './geometry.js'
import { periodAt } from './rhythm.js'
import { pointOnEdge } from './people.js'
import { routeStyle } from './palette.js'

export const GREEN_USES = ['recreation', 'cemetery', 'wasteland']
const TREE_GAP_M = 13
const MAIN_WALKS = 60 // a main street has at least this many walks per hour at its busiest
const LAMP_GAP_M = 36
const LAMP_NEAR_M = 55 // lamps this close to a place belong to it
const LAMPS_AT_PLACE = 4
const QUIET_WALKS = 5 // after 23:00, lamps on streets with fewer walks per hour dim
const CELL_M = 40

// The same "random" numbers on every visit.
export function seeded(seed) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function toSegment(x, y, [ax, ay], [bx, by]) {
  const len2 = (bx - ax) ** 2 + (by - ay) ** 2
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len2)) : 0
  return Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y)
}

// Quick checks against all streets (at their widest on the map) and all buildings.
export function makeClearance(kit, model) {
  const periods = Object.values(model.days).flatMap((d) => d.periods)
  const peak = kit.network.edges.map((_, k) => Math.max(...periods.map((p) => p.volume[k])))
  const half = peak.map((v) => (v >= 1 ? routeStyle(v / model.maxVolume).width / 2 : 1))
  const cells = new Map()
  const add = (kind, item, x0, y0, x1, y1) => {
    for (let c = Math.floor(x0 / CELL_M); c <= Math.floor(x1 / CELL_M); c++)
      for (let r = Math.floor(y0 / CELL_M); r <= Math.floor(y1 / CELL_M); r++) {
        const key = `${c} ${r}`
        if (!cells.has(key)) cells.set(key, { streets: [], buildings: [] })
        cells.get(key)[kind].push(item)
      }
  }
  const pad = 20
  kit.network.edges.forEach((e, k) => {
    for (let i = 1; i < e.pts.length; i++) {
      const [a, b] = [e.pts[i - 1], e.pts[i]]
      add('streets', { a, b, half: half[k] }, Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad)
    }
  })
  for (const b of kit.buildings.list) if (b.rings.length) add('buildings', b, b.bounds[0] - pad, b.bounds[1] - pad, b.bounds[2] + pad, b.bounds[3] + pad)
  const near = (x, y) => cells.get(`${Math.floor(x / CELL_M)} ${Math.floor(y / CELL_M)}`) ?? { streets: [], buildings: [] }
  return {
    peak,
    half,
    offStreets: (x, y, m) => near(x, y).streets.every((s) => toSegment(x, y, s.a, s.b) >= s.half + m),
    offBuildings: (x, y, m) =>
      near(x, y).buildings.every(
        (b) => !insideRings(x, y, b.rings) && b.rings.every((ring) => ring.every((p, i) => toSegment(x, y, p, ring[(i + 1) % ring.length]) >= m)),
      ),
  }
}

export function plantTrees(kit, clear) {
  const random = seeded(1926)
  const trees = []
  for (const plot of kit.plots) {
    if (!GREEN_USES.includes(plot.landuse)) continue
    const [x0, y0, x1, y1] = plot.bounds
    for (let gx = x0; gx < x1; gx += TREE_GAP_M) {
      for (let gy = y0; gy < y1; gy += TREE_GAP_M) {
        const x = gx + random() * TREE_GAP_M
        const y = gy + random() * TREE_GAP_M
        const size = 0.75 + random() * 0.6
        const cone = random() < 0.3
        const turn = random() * 2 * Math.PI
        const tint = random()
        const crown = 4.2 * size
        if (tint > 0.86 || !insideRings(x, y, plot.rings)) continue // some gaps look more natural
        if (clear.offStreets(x, y, crown) && clear.offBuildings(x, y, crown)) trees.push({ x, y, size, cone, turn, tint })
      }
    }
  }
  return trees
}

export function placeLamps(kit, clear, places) {
  const { edges } = kit.network
  const lamps = []
  const put = (k, along, side, gap) => {
    const e = edges[k]
    const [x, y] = pointOnEdge(e, along)
    const [x1, y1] = pointOnEdge(e, Math.min(1, along + 0.01))
    const [x0, y0] = pointOnEdge(e, Math.max(0, along - 0.01))
    const d = Math.hypot(x1 - x0, y1 - y0) || 1
    for (const s of [side, -side]) {
      const off = (clear.half[k] + 1.5) * s
      const at = { x: x - ((y1 - y0) / d) * off, y: y + ((x1 - x0) / d) * off, edge: k }
      if (lamps.some((l) => Math.hypot(l.x - at.x, l.y - at.y) < gap)) continue
      if (clear.offStreets(at.x, at.y, 0.5) && clear.offBuildings(at.x, at.y, 0.8)) return lamps.push(at)
    }
  }
  let side = 1
  edges.forEach((e, k) => {
    if (clear.peak[k] < MAIN_WALKS) return
    const n = Math.max(1, Math.round(e.length / LAMP_GAP_M))
    for (let i = 0; i < n; i++) put(k, (i + 0.5) / n, (side = -side), LAMP_GAP_M * 0.6)
  })
  // every place of the watchman gets a few, so his lamps are real ones on the map
  const own = places.map((p) => {
    const near = () => lamps.flatMap((l, i) => (Math.hypot(l.x - p.at[0], l.y - p.at[1]) <= LAMP_NEAR_M ? [i] : []))
    const spots = p.edges
      .flatMap((k) => [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => ({ k, t, at: pointOnEdge(edges[k], t) })))
      .map((s) => ({ ...s, d: Math.hypot(s.at[0] - p.at[0], s.at[1] - p.at[1]) }))
      .filter((s) => s.d < LAMP_NEAR_M - 12)
      .sort((a, b) => a.d - b.d)
    for (const gap of [14, 6, 3]) for (const s of spots) if (near().length < LAMPS_AT_PLACE) put(s.k, s.t, 1, gap)
    return near()
  })
  return { lamps, own: new Map(places.map((p, i) => [p.name, own[i]])) }
}

// How bright each lamp is at this hour, from 0 to 1.
export function lampLevels(lamps, model, day, hour) {
  const late = hour >= 23 || hour < 7
  const period = model.days[day].periods[periodAt(hour)]
  const share = period.walks > 0 ? model.days[day].hours[hour].walks / period.walks : 0
  return lamps.map((l) => (late && period.volume[l.edge] * share < QUIET_WALKS ? 0.22 : 1))
}
