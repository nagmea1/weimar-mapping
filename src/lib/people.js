// A modelled day of walking: who leaves home, where they go, and which streets they use.
// All hours and habits come from rhythm.js and are assumptions, not counts.
import { boundsOf, clipRingToConvex, insideRings, openRing, signedArea } from './geometry.js'
import { nearestWalkableNode, walkDistances, WALK_M_PER_MIN } from './reach.js'
import { DAYS, hoursOf, LEVELS, PERIODS, REASONS } from './rhythm.js'

const PLOT_REACH_M = 25 // a street node this close to a park or square is a way into it
const ROUTE_COUNT = 5
const ROUTE_MAX_M = 700
const ROUTE_MIN_M = 100
const ROUTE_GAP_M = 80 // the busiest routes start at least this far apart
const ROUTE_DROP = 0.6 // a route ends where use falls below this share of its busiest street
const ROUTE_MAX_TURN = Math.cos((75 * Math.PI) / 180)

export function buildPeople(kit) {
  const net = kit.network
  const n = net.nodes.length
  const { homes, residents, cellsWithoutFigure } = residentsPerNode(kit)
  const pull = pullPerNode(kit)

  // One tree of shortest paths per node: how far every other node is, and by which street
  // you arrive there.
  const dist = []
  const via = []
  const loads = REASONS.map(() => new Float64Array(net.edges.length))
  const metres = REASONS.map(() => 0)
  const arriving = new Float64Array(n)
  for (let o = 0; o < n; o++) {
    const trace = { via: new Int32Array(n).fill(-1), order: [] }
    const d = walkDistances(net, o, Infinity, trace)
    dist.push(d)
    via.push(trace.via)
    if (homes[o] <= 0) continue
    REASONS.forEach((reason, r) => {
      // Share this node's residents out over all destinations...
      const total = destinationWeights(pull[r], d, reason.decay, o, arriving)
      if (total <= 0) return
      // ...then walk back from the far end, adding everyone up street by street.
      for (let i = trace.order.length - 1; i > 0; i--) {
        const v = trace.order[i]
        const k = trace.via[v]
        const e = net.edges[k]
        const people = (arriving[v] * homes[o]) / total
        loads[r][k] += people
        metres[r] += people * e.length
        arriving[e.a === v ? e.b : e.a] += arriving[v]
      }
    })
  }

  const days = Object.fromEntries(DAYS.map(({ key }) => [key, prepareDay(net, key, loads, metres, residents)]))
  const maxVolume = Math.max(...Object.values(days).flatMap((d) => d.periods.map((p) => p.maxVolume)))
  return { net, homes, homesCum: cumulative(homes), pull, dist, via, loads, residents, cellsWithoutFigure, days, maxVolume }
}

// Residents at each street node. A census cell's residents are shared among the buildings in
// it by residential floor area, and each building uses its nearest node. Cells that cross the
// kit edge count only by the share inside; cells without a figure are left out.
function residentsPerNode(kit) {
  const net = kit.network
  const [x0, y0, x1, y1] = kit.bounds
  const box = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  const homes = new Float64Array(net.nodes.length)
  const candidates = kit.buildings.list
    .filter((b) => b.node >= 0 && b.floorArea.residential > 0)
    .map((b) => ({ ...b, area: b.floorArea.residential }))
  let residents = 0
  let cellsWithoutFigure = 0
  for (const cell of kit.cells) {
    const inside = clipRingToConvex(cell.ring, box)
    const share = inside.length ? Math.abs(signedArea(inside)) / cell.area : 0
    if (share <= 0) continue
    if (cell.population === null) {
      cellsWithoutFigure++
      continue
    }
    const people = cell.population * share
    if (people <= 0) continue
    residents += people
    const here = candidates.filter((b) => insideRings(b.centre[0], b.centre[1], [cell.ring]))
    const area = here.reduce((a, b) => a + b.area, 0)
    if (area > 0) for (const b of here) homes[b.node] += (people * b.area) / area
    else homes[nearestWalkableNode(net, ...middle(inside)).node] += people // no known home in the cell
  }
  return { homes, residents, cellsWithoutFigure }
}

// How strongly each node pulls people, per reason.
function pullPerNode(kit) {
  const net = kit.network
  return REASONS.map((reason) => {
    const pull = new Float64Array(net.nodes.length)
    if (reason.uses) {
      for (const b of kit.buildings.list) {
        if (b.node < 0) continue
        for (const [use, weight] of Object.entries(reason.uses)) pull[b.node] += (b.floorArea[use] || 0) * weight
      }
    }
    if (reason.landuse) {
      // A park or square is shared among all street nodes in it or at its edge.
      for (const plot of kit.plots) {
        const weight = reason.landuse[plot.landuse]
        if (!weight) continue
        const near = net.walkableNodes.filter((i) => nearPlot(net.nodes[i], plot))
        const nodes = near.length ? near : [nearestWalkableNode(net, ...middle(plot.rings[0])).node]
        for (const i of nodes) pull[i] += (plot.area * weight) / nodes.length
      }
    }
    return pull
  })
}

function nearPlot({ x, y }, plot) {
  const [x0, y0, x1, y1] = plot.bounds
  const m = PLOT_REACH_M
  if (x < x0 - m || x > x1 + m || y < y0 - m || y > y1 + m) return false
  if (insideRings(x, y, plot.rings)) return true
  return plot.rings.some((ring) =>
    ring.some(([bx, by], i) => {
      const [ax, ay] = ring[(i + ring.length - 1) % ring.length]
      const len2 = (bx - ax) ** 2 + (by - ay) ** 2
      const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len2)) : 0
      return Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y) <= m
    }),
  )
}

const middle = (ring) => {
  const [x0, y0, x1, y1] = boundsOf(ring)
  return [(x0 + x1) / 2, (y0 + y1) / 2]
}

// Weight of every destination seen from one start: its pull, fading with walking distance.
function destinationWeights(pull, dist, decay, origin, out) {
  let total = 0
  for (let v = 0; v < pull.length; v++) {
    const w = v !== origin && pull[v] > 0 ? pull[v] * Math.exp(-dist[v] / decay) : 0
    out[v] = w
    total += w
  }
  return total
}

// Walks per hour, people out at once, street use and busiest routes for one kind of day.
function prepareDay(net, day, loads, metres, residents) {
  const share = (list) => {
    const sum = list.reduce((a, b) => a + b, 0)
    return list.map((v) => v / sum)
  }
  const rates = REASONS.map((reason) => {
    const d = reason[day]
    return { out: share(d.out).map((s) => s * d.outings), back: share(d.back).map((s) => s * d.outings) }
  })
  const hours = Array.from({ length: 24 }, (_, h) => {
    const byReason = rates.map((r) => (r.out[h] + r.back[h]) * residents)
    const outShare = rates.map((r) => r.out[h] / (r.out[h] + r.back[h] || 1))
    // walks per hour × hours per walk = people walking at the same moment
    const outside = byReason.map((w, r) => (w * metres[r]) / residents / WALK_M_PER_MIN / 60)
    return { walks: sumOf(byReason), byReason, outShare, outside, people: sumOf(outside) }
  })
  const busiest = Math.max(...hours.map((h) => h.walks))
  const periods = PERIODS.map((p) => {
    const list = hoursOf(p)
    const walks = sumOf(list.map((h) => hours[h].walks)) / list.length
    const byReason = REASONS.map((_, r) => sumOf(list.map((h) => hours[h].byReason[r])) / list.length)
    const volume = new Float64Array(net.edges.length) // walks per hour on each street
    REASONS.forEach((_, r) => {
      const rate = byReason[r] / residents
      for (let k = 0; k < volume.length; k++) volume[k] += loads[r][k] * rate
    })
    const level = LEVELS.find((l) => walks / busiest >= l.from).label
    return { walks, byReason, level, volume, maxVolume: Math.max(...volume), routes: busiestRoutes(net, volume) }
  })
  return { hours, busiest, periods, walks: sumOf(hours.map((h) => h.walks)) }
}

const sumOf = (list) => list.reduce((a, b) => a + b, 0)

function cumulative(list) {
  let sum = 0
  return Float64Array.from(list, (v) => (sum += v))
}

// The busiest continuous stretches: start at the busiest street, then keep following the
// busiest way on at both ends until use drops clearly or the way turns off sharply.
export function busiestRoutes(net, volume) {
  const order = [...volume.keys()].sort((a, b) => volume[b] - volume[a])
  const used = new Set()
  const taken = []
  const routes = []
  for (const seed of order) {
    if (routes.length === ROUTE_COUNT || volume[seed] <= 0) break
    if (used.has(seed)) continue
    const [mx, my] = pointOnEdge(net.edges[seed], 0.5)
    if (taken.some(([x, y]) => Math.hypot(x - mx, y - my) < ROUTE_GAP_M)) continue
    const { a, b } = net.edges[seed]
    const seen = new Set([a, b])
    const edges = [seed]
    let length = net.edges[seed].length
    const ends = [
      { node: a, edge: seed, open: true },
      { node: b, edge: seed, open: true },
    ]
    while (ends.some((e) => e.open)) {
      let best = null
      for (const end of ends) {
        if (!end.open) continue
        const inward = heading(net.edges[end.edge], end.node)
        end.open = false
        for (const k of net.adjacency[end.node]) {
          const e = net.edges[k]
          const next = e.a === end.node ? e.b : e.a
          const away = heading(e, end.node)
          const straight = -(inward[0] * away[0] + inward[1] * away[1])
          if (used.has(k) || seen.has(next) || straight < ROUTE_MAX_TURN) continue
          if (volume[k] < ROUTE_DROP * volume[seed] || length + e.length > ROUTE_MAX_M) continue
          end.open = true
          if (!best || volume[k] > volume[best.k]) best = { end, k, next }
        }
      }
      if (!best) break
      best.end.node = best.next
      best.end.edge = best.k
      seen.add(best.next)
      length += net.edges[best.k].length
      if (best.end === ends[0]) edges.unshift(best.k)
      else edges.push(best.k)
    }
    if (length < ROUTE_MIN_M) continue
    for (const k of edges) {
      used.add(k)
      for (const t of [0, 0.5, 1]) taken.push(pointOnEdge(net.edges[k], t))
    }
    const walks = sumOf(edges.map((k) => volume[k] * net.edges[k].length)) / length
    routes.push({ edges, length, walks, label: middleOfRoute(net, edges, length) })
  }
  return routes.sort((p, q) => q.walks - p.walks)
}

// Direction in which an edge leaves one of its end nodes.
function heading(e, node) {
  const [p, q] = e.a === node ? e.pts : [e.pts[e.pts.length - 1], e.pts[e.pts.length - 2]]
  const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
  return [(q[0] - p[0]) / d, (q[1] - p[1]) / d]
}

function middleOfRoute(net, edges, length) {
  let s = 0
  for (const k of edges) {
    s += net.edges[k].length
    if (s >= length / 2) return pointOnEdge(net.edges[k], 0.5)
  }
}

// The point a share t (0 to 1) of the way from an edge's `a` end to its `b` end.
export function pointOnEdge(e, t) {
  const g = t * e.cum[e.cum.length - 1]
  let i = 1
  while (i < e.pts.length - 1 && g > e.cum[i]) i++
  const seg = e.cum[i] - e.cum[i - 1]
  const u = seg > 0 ? (g - e.cum[i - 1]) / seg : 0
  const [ax, ay] = e.pts[i - 1]
  const [bx, by] = e.pts[i]
  return [ax + u * (bx - ax), ay + u * (by - ay)]
}

// Pick one walk at random from the same model that gives the street counts, so the dots and
// the lines agree. `midway` picks a walk already under way: longer walks are then more likely,
// because people on long walks are out for longer.
export function sampleWalk(model, reason, outShare, midway) {
  const { net, homes, homesCum, pull, dist, via } = model
  for (let attempt = 0; attempt < 40; attempt++) {
    const o = pickCumulative(homesCum)
    if (homes[o] <= 0) continue
    const weights = new Float64Array(net.nodes.length)
    if (destinationWeights(pull[reason], dist[o], REASONS[reason].decay, o, weights) <= 0) continue
    const d = pickCumulative(cumulative(weights))
    const length = dist[o][d]
    if (midway && attempt < 39 && Math.random() * 2500 > length) continue
    // steps from destination back to the start, then turned round for a walk out
    let steps = []
    for (let v = d; v !== o; ) {
      const k = via[o][v]
      const e = net.edges[k]
      const next = e.a === v ? e.b : e.a
      steps.push({ edge: k, forward: e.a === v })
      v = next
    }
    if (Math.random() < outShare) steps = steps.reverse().map((s) => ({ ...s, forward: !s.forward }))
    return { reason, steps, length }
  }
  return null
}

function pickCumulative(cum) {
  const target = Math.random() * cum[cum.length - 1]
  let lo = 0
  let hi = cum.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (cum[mid] > target) hi = mid
    else lo = mid + 1
  }
  return lo
}

// Parks, squares and other plots in metres.
export function preparePlots(fc, toXY) {
  return fc.features.flatMap((f) => {
    const parts = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    return parts.map((part) => {
      const rings = part.map((ring) => openRing(ring.map(([lon, lat]) => toXY(lon, lat))))
      const [outer, ...holes] = rings.map((r) => Math.abs(signedArea(r)))
      return { landuse: f.properties.landuse, rings, bounds: boundsOf(rings[0]), area: outer - sumOf(holes) }
    })
  })
}
