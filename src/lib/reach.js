// How far can you walk from a point, and who lives there?
import ClipperLib from 'clipper-lib'
import { insideRings, segSegDist2, boundsOf, boundsOverlap, clipRingToConvex, signedArea } from './geometry.js'

export const WALK_M_PER_MIN = 80 // 4.8 km/h
export const MINUTES = [5, 10, 15]
export const BAND_M = 25 // on each side of a street
export const SNAP_M = 100 // furthest a click may be from a walkable street

const SCALE = 100 // Clipper needs whole numbers: work in centimetres
const ARC_TOLERANCE_M = 0.05 // round ends are drawn to within 5 cm of a true circle
const MIN_OVERLAP_M2 = 0.01 // a census cell overlaps an area if they share more than this

export function computeReach(kit, x, y) {
  const net = kit.network
  // Is any walkable street within 100 m? If so, start at the nearest walkable node.
  const street = nearestStreetDistance(net, x, y)
  const start = nearestWalkableNode(net, x, y)
  if (start.node < 0 || street > SNAP_M) {
    return { ok: false, click: [x, y], nearestDistance: street }
  }
  const maxLength = MINUTES[MINUTES.length - 1] * WALK_M_PER_MIN
  const dist = walkDistances(net, start.node, maxLength)

  const levels = MINUTES.map((minutes) => {
    const limit = minutes * WALK_M_PER_MIN
    const pieces = reachedPieces(net, dist, limit)
    const band = bandAround(pieces, BAND_M)
    return { minutes, limit, pieces, band }
  })

  // buildingLevel[i] = the first area (0 = 5 min, 1 = 10, 2 = 15) the building touches, or -1
  const buildingLevel = buildingsTouched(kit.buildings, levels)
  levels.forEach((level, k) => {
    level.buildings = buildingLevel.reduce((n, l) => n + (l >= 0 && l <= k ? 1 : 0), 0)
    level.census = countResidents(kit.cells, level.band)
  })

  const node = net.nodes[start.node]
  return {
    ok: true,
    click: [x, y],
    start: { node: start.node, id: node.id, x: node.x, y: node.y, distance: start.distance },
    levels,
    buildingLevel,
  }
}

export function nearestStreetDistance(net, x, y) {
  let best = Infinity
  for (const e of net.edges) {
    for (let i = 0; i < e.pts.length - 1; i++) {
      const [ax, ay] = e.pts[i]
      const [bx, by] = e.pts[i + 1]
      const dx = bx - ax
      const dy = by - ay
      const len2 = dx * dx + dy * dy
      const t = len2 > 0 ? clamp(((x - ax) * dx + (y - ay) * dy) / len2, 0, 1) : 0
      best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y))
    }
  }
  return best
}

export function nearestWalkableNode(net, x, y) {
  let node = -1
  let distance = Infinity
  for (const i of net.walkableNodes) {
    const n = net.nodes[i]
    const d = Math.hypot(n.x - x, n.y - y)
    if (d < distance) {
      distance = d
      node = i
    }
  }
  return { node, distance }
}

// Shortest walking distance in metres from the start node to every node (Dijkstra).
// Nodes further than maxLength are left at Infinity or at a value above maxLength.
// `trace` is optional. It collects the route: trace.via[node] is the edge by which you arrive,
// and trace.order lists the nodes from nearest to furthest.
export function walkDistances(net, start, maxLength, trace = null) {
  const dist = new Float64Array(net.nodes.length).fill(Infinity)
  dist[start] = 0
  const heap = new MinHeap()
  heap.push(0, start)
  while (heap.size) {
    const [d, u] = heap.pop()
    if (d > dist[u]) continue
    if (d > maxLength) break
    trace?.order.push(u)
    for (const k of net.adjacency[u]) {
      const e = net.edges[k]
      const v = e.a === u ? e.b : e.a
      const nd = d + e.length
      if (nd < dist[v]) {
        dist[v] = nd
        if (trace) trace.via[v] = k
        heap.push(nd, v)
      }
    }
  }
  return dist
}

// The street pieces you can reach within `limit` metres: whole edges, and the part
// of an edge you can walk into from either end before the time runs out.
export function reachedPieces(net, dist, limit) {
  const pieces = []
  for (const e of net.edges) {
    const fromA = clamp(limit - dist[e.a], 0, e.length)
    const fromB = clamp(limit - dist[e.b], 0, e.length)
    if (fromA <= 0 && fromB <= 0) continue
    if (fromA + fromB >= e.length) {
      pieces.push(e.pts)
      continue
    }
    if (fromA > 0) pieces.push(subLine(e, 0, fromA))
    if (fromB > 0) pieces.push(subLine(e, e.length - fromB, e.length))
  }
  return pieces
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

// Part of an edge between s0 and s1 metres from its `from` end, measured in the edge's
// own `length`, and placed on the drawn line in the same proportion.
function subLine(e, s0, s1) {
  const total = e.cum[e.cum.length - 1]
  const g0 = (s0 / e.length) * total
  const g1 = (s1 / e.length) * total
  const out = [pointAt(e, g0)]
  for (let i = 1; i < e.pts.length - 1; i++) if (e.cum[i] > g0 && e.cum[i] < g1) out.push(e.pts[i])
  out.push(pointAt(e, g1))
  return out
}

function pointAt(e, g) {
  const { pts, cum } = e
  for (let i = 1; i < pts.length; i++) {
    if (g <= cum[i] || i === pts.length - 1) {
      const seg = cum[i] - cum[i - 1]
      const t = seg > 0 ? clamp((g - cum[i - 1]) / seg, 0, 1) : 0
      return [pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])]
    }
  }
  return pts[0]
}

// A band of `band` metres on each side of every piece, with round ends,
// all joined into one shape (with holes where the band doesn't reach).
// For speed the pieces are widened and joined tile by tile, then the tiles are joined
// in pairs; the result is the same shape as joining everything at once.
const TILE_M = 200

export function bandAround(pieces, band) {
  const tiles = new Map()
  for (const line of pieces) {
    const path = line.map(([x, y]) => ({ X: Math.round(x * SCALE), Y: Math.round(y * SCALE) }))
    const [ax, ay] = line[0]
    const [bx, by] = line[line.length - 1]
    const key = zOrder(Math.floor((ax + bx) / 2 / TILE_M) + 512, Math.floor((ay + by) / 2 / TILE_M) + 512)
    if (!tiles.has(key)) tiles.set(key, [])
    tiles.get(key).push(path)
  }
  let parts = [...tiles.keys()].sort((a, b) => a - b).map((key) => {
    const offset = new ClipperLib.ClipperOffset(2, ARC_TOLERANCE_M * SCALE)
    offset.AddPaths(tiles.get(key), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etOpenRound)
    const out = new ClipperLib.Paths()
    offset.Execute(out, band * SCALE)
    return out
  })
  while (parts.length > 1) {
    const next = []
    for (let i = 0; i < parts.length; i += 2) next.push(i + 1 < parts.length ? union(parts[i], parts[i + 1]) : parts[i])
    parts = next
  }
  const tree = new ClipperLib.PolyTree()
  if (parts.length) {
    const c = new ClipperLib.Clipper()
    c.AddPaths(parts[0], ClipperLib.PolyType.ptSubject, true)
    c.Execute(ClipperLib.ClipType.ctUnion, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero)
  }

  const toXY = (path) => path.map((p) => [p.X / SCALE, p.Y / SCALE])
  const polygons = []
  const walk = (node) => {
    for (const outerNode of node.Childs()) {
      const outer = toXY(outerNode.Contour())
      const holes = []
      for (const holeNode of outerNode.Childs()) {
        holes.push(toXY(holeNode.Contour()))
        walk(holeNode) // islands inside a hole
      }
      polygons.push({ outer, holes })
    }
  }
  walk(tree)

  // Make outer rings anticlockwise and holes clockwise, so signed areas add up.
  const rings = []
  for (const p of polygons) {
    if (signedArea(p.outer) < 0) p.outer.reverse()
    for (const h of p.holes) if (signedArea(h) > 0) h.reverse()
    rings.push(p.outer, ...p.holes)
  }
  const area = rings.reduce((a, r) => a + signedArea(r), 0)
  const bounds = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of polygons) boundsOf(p.outer, bounds)
  return { polygons, rings, area, bounds }
}

function union(a, b) {
  const c = new ClipperLib.Clipper()
  c.AddPaths(a, ClipperLib.PolyType.ptSubject, true)
  c.AddPaths(b, ClipperLib.PolyType.ptClip, true)
  const out = new ClipperLib.Paths()
  c.Execute(ClipperLib.ClipType.ctUnion, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero)
  return out
}

// Interleave the bits of two tile numbers so that tiles next to each other sort together.
function zOrder(i, j) {
  let z = 0
  for (let bit = 0; bit < 10; bit++) z |= ((i >> bit) & 1) << (2 * bit) | ((j >> bit) & 1) << (2 * bit + 1)
  return z
}

// Which buildings touch each area? A footprint touches the band if it comes within
// `band` metres of a reached piece: the same test as "overlaps the band".
function buildingsTouched(buildings, levels) {
  const { list, grid } = buildings
  const level = new Int8Array(list.length).fill(-1)
  const seen = new Int32Array(list.length).fill(-1)
  let stamp = 0
  levels.forEach((lv, k) => {
    const r = BAND_M
    const r2 = r * r
    for (const line of lv.pieces) {
      for (let i = 0; i < line.length - 1; i++) {
        const [px, py] = line[i]
        const [qx, qy] = line[i + 1]
        const seg = [Math.min(px, qx), Math.min(py, qy), Math.max(px, qx), Math.max(py, qy)]
        stamp++
        for (let row = grid.row(seg[1] - r); row <= grid.row(seg[3] + r); row++) {
          for (let col = grid.col(seg[0] - r); col <= grid.col(seg[2] + r); col++) {
            for (const bi of grid.cells[row * grid.cols + col]) {
              if (level[bi] >= 0 || seen[bi] === stamp) continue
              seen[bi] = stamp
              const b = list[bi]
              if (!boundsOverlap(b.bounds, seg, r)) continue
              if (touches(b, px, py, qx, qy, r2)) level[bi] = k
            }
          }
        }
      }
    }
  })
  return level
}

function touches(b, px, py, qx, qy, r2) {
  if (insideRings(px, py, b.rings)) return true
  for (const ring of b.rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      if (segSegDist2(px, py, qx, qy, ring[j][0], ring[j][1], ring[i][0], ring[i][1]) <= r2) return true
    }
  }
  return false
}

// Residents in an area: for every census cell that overlaps it, the cell's population
// times the share of the cell's area that lies inside. Cells without a published
// figure (population null) are left out of the sum and counted separately.
export function countResidents(cells, band) {
  let sum = 0
  let overlapping = 0
  let withoutFigure = 0
  for (const cell of cells) {
    if (!boundsOverlap(cell.bounds, band.bounds)) continue
    let inside = 0
    for (const ring of band.rings) inside += signedArea(clipRingToConvex(ring, cell.ring))
    if (inside <= MIN_OVERLAP_M2) continue
    overlapping++
    if (cell.population === null) {
      withoutFigure++
      continue
    }
    sum += cell.population * Math.min(1, inside / cell.area)
  }
  return { residents: Math.round(sum / 10) * 10, exact: sum, overlapping, withoutFigure }
}

class MinHeap {
  constructor() {
    this.keys = []
    this.vals = []
  }
  get size() {
    return this.keys.length
  }
  push(key, val) {
    const { keys, vals } = this
    let i = keys.length
    keys.push(key)
    vals.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (keys[p] <= key) break
      keys[i] = keys[p]
      vals[i] = vals[p]
      i = p
    }
    keys[i] = key
    vals[i] = val
  }
  pop() {
    const { keys, vals } = this
    const top = [keys[0], vals[0]]
    const k = keys.pop()
    const v = vals.pop()
    if (keys.length) {
      let i = 0
      const n = keys.length
      for (;;) {
        let c = 2 * i + 1
        if (c >= n) break
        if (c + 1 < n && keys[c + 1] < keys[c]) c++
        if (keys[c] >= k) break
        keys[i] = keys[c]
        vals[i] = vals[c]
        i = c
      }
      keys[i] = k
      vals[i] = v
    }
    return top
  }
}
