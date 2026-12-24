// Load the city kit from public/data/ and turn it into shapes in metres.
import { preparePlots } from './people.js'
import { nearestWalkableNode } from './reach.js'
import { makeProjection, openRing, signedArea, boundsOf } from './geometry.js'

const FILES = ['kit.json', 'buildings.geojson', 'streets.graph.json', 'zensus.geojson', 'plots.geojson', 'opening_hours.json', 'students.json']

// Every file goes through import.meta.env.BASE_URL, so the same code works on
// localhost (base "/") and on GitHub Pages (base "/<repo>/").
export async function loadKit(base) {
  const [kit, buildings, graph, zensus, plots, openingHours, students] = await Promise.all(
    FILES.map(async (name) => {
      const res = await fetch(`${base}data/${name}`)
      if (!res.ok) throw new Error(`data/${name}: ${res.status}`)
      return res.json()
    }),
  )
  return prepareKit({ kit, buildings, graph, zensus, plots, openingHours, students })
}

export function prepareKit({ kit, buildings, graph, zensus, plots, openingHours, students }) {
  const { toXY } = makeProjection(kit.center)
  const [w, s, e, n] = kit.bbox
  const [x0, y0] = toXY(w, s)
  const [x1, y1] = toXY(e, n)
  const network = prepareNetwork(graph, toXY)
  return {
    info: kit,
    project: toXY,
    bounds: [x0, y0, x1, y1],
    network,
    buildings: prepareBuildings(buildings, toXY, network),
    cells: prepareCells(zensus, toXY),
    plots: preparePlots(plots, toXY),
    places: openingHours.places.map((p) => ({ kind: p.kind, open: p.open, at: toXY(p.lon, p.lat) })),
    universities: students.universities,
  }
}

// The walking network: only walkable edges, each with its length in metres from the file.
function prepareNetwork(graph, toXY) {
  const indexOf = new Map()
  const nodes = graph.nodes.map((node, i) => {
    indexOf.set(node.id, i)
    const [x, y] = toXY(node.lon, node.lat)
    return { id: node.id, x, y }
  })
  const adjacency = nodes.map(() => [])
  const edges = []
  for (const edge of graph.edges) {
    if (edge.walkable !== true) continue
    const a = indexOf.get(edge.from)
    const b = indexOf.get(edge.to)
    if (a === undefined || b === undefined || !(edge.length >= 0)) continue
    let pts = edge.coords.map(([lon, lat]) => toXY(lon, lat))
    // make sure the drawn line runs from `from` to `to`
    const d = (p, k) => Math.hypot(p[0] - nodes[k].x, p[1] - nodes[k].y)
    if (d(pts[0], b) < d(pts[0], a)) pts = pts.reverse()
    const cum = [0]
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    }
    const k = edges.length
    edges.push({ id: edge.id, a, b, length: edge.length, pts, cum })
    adjacency[a].push(k)
    adjacency[b].push(k)
  }
  const walkableNodes = []
  adjacency.forEach((list, i) => list.length && walkableNodes.push(i))
  return { nodes, edges, adjacency, walkableNodes }
}

// Buildings: footprints in metres (outer rings anticlockwise, courtyards clockwise),
// plus a coarse grid so we only test buildings near a street.
const GRID_M = 50

function prepareBuildings(fc, toXY, network) {
  const list = fc.features.map((f, index) => {
    const g = f.geometry
    const parts = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []
    const polygons = []
    for (const part of parts) {
      const rings = part.map((ring) => openRing(ring.map(([lon, lat]) => toXY(lon, lat)))).filter((r) => r.length >= 3)
      if (!rings.length) continue
      const [outer, ...holes] = rings
      if (signedArea(outer) < 0) outer.reverse()
      for (const h of holes) if (signedArea(h) > 0) h.reverse()
      polygons.push({ outer, holes })
    }
    const rings = polygons.flatMap((p) => [p.outer, ...p.holes])
    const bounds = [Infinity, Infinity, -Infinity, -Infinity]
    for (const r of rings) boundsOf(r, bounds)
    const p = f.properties
    const centre = [(bounds[0] + bounds[2]) / 2, (bounds[1] + bounds[3]) / 2]
    return {
      index,
      id: p.id,
      use: p.use ?? null,
      height: Number(p.height) || 0,
      floors: p.floors,
      floorArea: p.floor_area_m2 ?? {}, // m² per use
      centre,
      node: rings.length ? nearestWalkableNode(network, ...centre).node : -1, // the street node people use
      polygons,
      rings,
      bounds,
    }
  })

  const all = [Infinity, Infinity, -Infinity, -Infinity]
  for (const b of list) if (b.rings.length) boundsOf([[b.bounds[0], b.bounds[1]], [b.bounds[2], b.bounds[3]]], all)
  const cols = Math.max(1, Math.ceil((all[2] - all[0]) / GRID_M))
  const rows = Math.max(1, Math.ceil((all[3] - all[1]) / GRID_M))
  const cells = Array.from({ length: cols * rows }, () => [])
  const col = (x) => Math.min(cols - 1, Math.max(0, Math.floor((x - all[0]) / GRID_M)))
  const row = (y) => Math.min(rows - 1, Math.max(0, Math.floor((y - all[1]) / GRID_M)))
  for (const b of list) {
    if (!b.rings.length) continue
    for (let r = row(b.bounds[1]); r <= row(b.bounds[3]); r++) {
      for (let c = col(b.bounds[0]); c <= col(b.bounds[2]); c++) cells[r * cols + c].push(b.index)
    }
  }
  const grid = { cells, cols, rows, col, row }
  return { list, grid }
}

// Census cells: each 100 m square in metres, with its own area to share residents out.
function prepareCells(fc, toXY) {
  return fc.features.map((f) => {
    const ring = openRing(f.geometry.coordinates[0].map(([lon, lat]) => toXY(lon, lat)))
    const p = f.properties
    return {
      id: p.id,
      population: typeof p.population === 'number' ? p.population : null,
      ring,
      area: Math.abs(signedArea(ring)),
      bounds: boundsOf(ring),
    }
  })
}
