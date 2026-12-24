// A modelled day of walking: who leaves home, where they go, and which streets they use.
// All habits come from rhythm.js and are assumptions, not counts. Opening hours come from
// OpenStreetMap where it has them; they decide where people can go at each hour.
import { boundsOf, clipRingToConvex, insideRings, openRing, signedArea } from './geometry.js'
import { nearestWalkableNode, walkDistances, WALK_M_PER_MIN } from './reach.js'
import { DAYS, HOURS_FOR_USE, hoursOf, LEVELS, periodAt, PERIODS, REASONS } from './rhythm.js'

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
  const { pullAt, placeCount } = pullPerNode(kit)

  // One tree of shortest paths per node: how far every other node is, by which street you
  // arrive there, and the nodes from nearest to furthest.
  const trees = net.nodes.map((_, o) => {
    const trace = { via: new Int32Array(n).fill(-1), order: [] }
    return { dist: walkDistances(net, o, Infinity, trace), via: trace.via, order: trace.order }
  })

  const days = Object.fromEntries(
    DAYS.map(({ key }) => [key, prepareDay(net, key, walksOfDay(net, key, homes, trees, pullAt), residents)]),
  )
  const maxVolume = Math.max(...Object.values(days).flatMap((d) => d.periods.map((p) => p.maxVolume)))
  const { universities } = kit
  return { net, universities, homes, homesCum: cumulative(homes), pullAt, trees, residents, cellsWithoutFigure, placeCount, days, maxVolume }
}

// Walks per resident in each hour, out and back, for every reason.
function ratesOf(day) {
  const share = (list) => {
    const sum = sumOf(list)
    return list.map((v) => v / sum)
  }
  return REASONS.map((reason) => {
    const d = reason[day]
    return { out: share(d.out).map((s) => s * d.outings), back: share(d.back).map((s) => s * d.outings) }
  })
}

// Send everyone on their way, hour by hour: the walks per hour on each street in each part of
// the day, and the metres walked per hour for each reason.
function walksOfDay(net, day, homes, trees, pullAt) {
  const n = net.nodes.length
  const rates = ratesOf(day)
  const volumes = PERIODS.map(() => new Float64Array(net.edges.length))
  const metres = REASONS.map(() => new Float64Array(24))
  const periodOfHour = Array.from({ length: 24 }, (_, h) => periodAt(h))
  const trips = REASONS.flatMap((reason, r) =>
    ['out', 'back'].flatMap((way) =>
      rates[r][way].flatMap((rate, h) => {
        if (rate <= 0) return []
        const pull = pullAt(r, day, h, way)
        const nodes = [...pull.keys()].filter((v) => pull[v] > 0)
        return [{ r, h, rate, nodes, pull, period: periodOfHour[h] }]
      }),
    ),
  )
  const arriving = PERIODS.map(() => new Float64Array(n))
  const fade = REASONS.map(() => new Float64Array(n))
  trees.forEach(({ dist, via, order }, o) => {
    if (homes[o] <= 0) return
    REASONS.forEach((reason, r) => {
      for (let v = 0; v < n; v++) fade[r][v] = v === o ? 0 : Math.exp(-dist[v] / reason.decay)
    })
    // Share this node's residents out over all destinations...
    for (const { r, h, rate, nodes, pull, period } of trips) {
      let total = 0
      for (const v of nodes) total += pull[v] * fade[r][v]
      if (total <= 0) continue
      const people = (homes[o] * rate) / total
      const perHour = people / hoursOf(PERIODS[period]).length
      let walked = 0
      for (const v of nodes) {
        const w = pull[v] * fade[r][v]
        arriving[period][v] += w * perHour
        walked += w * dist[v]
      }
      metres[r][h] += walked * people
    }
    // ...then walk back from the far end, adding everyone up street by street.
    arriving.forEach((here, p) => {
      for (let i = order.length - 1; i > 0; i--) {
        const v = order[i]
        const e = net.edges[via[v]]
        volumes[p][via[v]] += here[v]
        here[e.a === v ? e.b : e.a] += here[v]
        here[v] = 0
      }
      here[o] = 0
    })
  })
  return { rates, volumes, metres }
}

// Residents at each street node. A census cell's residents are shared among the buildings in
// it by building size (footprint × height), using residential buildings only. Each building
// uses its nearest node. Cells that cross the
// kit edge count only by the share inside; cells without a figure are left out.
function residentsPerNode(kit) {
  const net = kit.network
  const [x0, y0, x1, y1] = kit.bounds
  const box = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  const homes = new Float64Array(net.nodes.length)
  const candidates = kit.buildings.list
    .filter((b) => b.node >= 0 && b.use === 'residential')
    .map((b) => ({ node: b.node, centre: b.centre, volume: sumOf(b.rings.map(signedArea)) * b.height }))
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
    const volume = sumOf(here.map((b) => b.volume))
    if (volume > 0) for (const b of here) homes[b.node] += (people * b.volume) / volume
    else homes[nearestWalkableNode(net, ...middle(inside)).node] += people // no known home in the cell
  }
  return { homes, residents, cellsWithoutFigure }
}

// How strongly each node pulls people, per reason, day and hour.
function pullPerNode(kit) {
  const net = kit.network
  const { hoursOfBuilding, placeCount } = matchPlaces(kit)
  const studentFactor = studentFactors(kit)
  const always = REASONS.map(() => new Float64Array(net.nodes.length))
  const timed = REASONS.map(() => []) // floor area that follows real opening hours
  REASONS.forEach((reason, r) => {
    if (reason.uses) {
      for (const b of kit.buildings.list) {
        if (b.node < 0) continue
        for (const [use, weight] of Object.entries(reason.uses)) {
          const pull = (b.floorArea[use] || 0) * weight * (use === 'education' ? (studentFactor.get(b.index) ?? 1) : 1)
          const places = pull > 0 && hoursOfBuilding.get(b.index)?.[HOURS_FOR_USE[use]]
          if (places) timed[r].push({ node: b.node, pull, places })
          else always[r][b.node] += pull
        }
      }
    }
    if (reason.landuse) {
      // A park or square is shared among all street nodes in it or at its edge.
      for (const plot of kit.plots) {
        const weight = reason.landuse[plot.landuse]
        if (!weight) continue
        const near = net.walkableNodes.filter((i) => nearPlot(net.nodes[i], plot))
        const nodes = near.length ? near : [nearestWalkableNode(net, ...middle(plot.rings[0])).node]
        for (const i of nodes) always[r][i] += (plot.area * weight) / nodes.length
      }
    }
  })

  // People walk to places that are open, and walk home from places that are open or closed
  // within the last hour. Places sharing a building share its floor area equally.
  const cache = new Map()
  const pullAt = (r, day, h, way) => {
    if (!timed[r].length) return always[r]
    const key = `${r} ${day} ${h} ${way}`
    if (!cache.has(key)) {
      const pull = always[r].slice()
      const before = (h + 23) % 24
      for (const t of timed[r]) {
        const open = t.places.map((o) => (!o ? 1 : way === 'back' ? Math.max(o[day][h], o[day][before]) : o[day][h]))
        pull[t.node] += (t.pull * sumOf(open)) / open.length
      }
      cache.set(key, pull)
    }
    return cache.get(key)
  }
  return { pullAt, placeCount }
}

// The two universities share the pull of all university buildings by their student numbers;
// within one university it is still shared by floor area. The pull of all of them together,
// compared with schools and workplaces, stays as it was.
function studentFactors(kit) {
  const own = kit.universities.map((u) => {
    const ids = new Set(u.buildings)
    const buildings = kit.buildings.list.filter((b) => ids.has(b.id))
    return { buildings, students: u.students, area: sumOf(buildings.map((b) => b.floorArea.education || 0)) }
  })
  const area = sumOf(own.map((u) => u.area))
  const students = sumOf(own.map((u) => u.students))
  const factors = new Map()
  for (const u of own) for (const b of u.buildings) factors.set(b.index, (u.students / students) * (area / u.area))
  return factors
}

// Find the building each OpenStreetMap place stands in. Places without hours are kept as
// null: they count as open at any hour, as every place without data does.
function matchPlaces(kit) {
  const { list, grid } = kit.buildings
  const hoursOfBuilding = new Map()
  const placeCount = { all: kit.places.length, withHours: 0, used: 0 }
  for (const { kind, open, at } of kit.places) {
    if (open) placeCount.withHours++
    const near = grid.cells[grid.row(at[1]) * grid.cols + grid.col(at[0])]
    const index = near.find((i) => insideRings(at[0], at[1], list[i].rings))
    if (index === undefined) continue
    if (!hoursOfBuilding.has(index)) hoursOfBuilding.set(index, {})
    const kinds = hoursOfBuilding.get(index)
    kinds[kind] = [...(kinds[kind] ?? []), open]
    const attracts = Object.entries(HOURS_FOR_USE).some(([use, k]) => k === kind && list[index].floorArea[use] > 0)
    if (open && attracts) placeCount.used++
  }
  return { hoursOfBuilding, placeCount }
}

export function nearPlot({ x, y }, plot) {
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
function prepareDay(net, day, { rates, volumes, metres }, residents) {
  const hours = Array.from({ length: 24 }, (_, h) => {
    const byReason = rates.map((r) => (r.out[h] + r.back[h]) * residents)
    const outShare = rates.map((r) => r.out[h] / (r.out[h] + r.back[h] || 1))
    // walks per hour × hours per walk = people walking at the same moment
    const outside = metres.map((m) => m[h] / WALK_M_PER_MIN / 60)
    return { walks: sumOf(byReason), byReason, outShare, outside, people: sumOf(outside) }
  })
  const busiest = Math.max(...hours.map((h) => h.walks))
  const periods = PERIODS.map((p, i) => {
    const list = hoursOf(p)
    const walks = sumOf(list.map((h) => hours[h].walks)) / list.length
    const byReason = REASONS.map((_, r) => sumOf(list.map((h) => hours[h].byReason[r])) / list.length)
    const volume = volumes[i] // walks per hour on each street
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
export function sampleWalk(model, { reason, day, hour, outShare }, midway) {
  const { net, homes, homesCum, pullAt, trees } = model
  for (let attempt = 0; attempt < 40; attempt++) {
    const o = pickCumulative(homesCum)
    if (homes[o] <= 0) continue
    const { dist, via } = trees[o]
    const way = Math.random() < outShare ? 'out' : 'back'
    const weights = new Float64Array(net.nodes.length)
    if (destinationWeights(pullAt(reason, day, hour, way), dist, REASONS[reason].decay, o, weights) <= 0) continue
    const d = pickCumulative(cumulative(weights))
    const length = dist[d]
    if (midway && attempt < 39 && Math.random() * 2500 > length) continue
    // steps from destination back to the start, then turned round for a walk out
    let steps = []
    for (let v = d; v !== o; ) {
      const k = via[v]
      const e = net.edges[k]
      const next = e.a === v ? e.b : e.a
      steps.push({ edge: k, forward: e.a === v })
      v = next
    }
    if (way === 'out') steps = steps.reverse().map((s) => ({ ...s, forward: !s.forward }))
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
