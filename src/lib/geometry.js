// Small geometry helpers. Everything works in metres on a flat local plane:
// x points east, y points north, (0, 0) is the centre of the kit.

const EARTH_RADIUS_M = 6371008.8
const RAD = Math.PI / 180

// Longitude/latitude to metres around a centre point. The kit is only 2 km across,
// so a flat plane is accurate to a few centimetres.
export function makeProjection([lon0, lat0]) {
  const kx = RAD * EARTH_RADIUS_M * Math.cos(lat0 * RAD)
  const ky = RAD * EARTH_RADIUS_M
  return {
    toXY: (lon, lat) => [(lon - lon0) * kx, (lat - lat0) * ky],
    toLonLat: (x, y) => [x / kx + lon0, y / ky + lat0],
  }
}

// Signed area of a ring (positive when it runs anticlockwise).
export function signedArea(ring) {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])
  }
  return a / 2
}

// Drop the repeated closing point of a GeoJSON ring and any repeated neighbours.
export function openRing(ring) {
  const out = []
  for (const p of ring) {
    const q = out[out.length - 1]
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p)
  }
  const first = out[0]
  const last = out[out.length - 1]
  if (out.length > 1 && first[0] === last[0] && first[1] === last[1]) out.pop()
  return out
}

export function boundsOf(points, b = [Infinity, Infinity, -Infinity, -Infinity]) {
  for (const [x, y] of points) {
    if (x < b[0]) b[0] = x
    if (y < b[1]) b[1] = y
    if (x > b[2]) b[2] = x
    if (y > b[3]) b[3] = y
  }
  return b
}

export function boundsOverlap(a, b, margin = 0) {
  return a[0] - margin <= b[2] && b[0] - margin <= a[2] && a[1] - margin <= b[3] && b[1] - margin <= a[3]
}

// Is the point inside the footprint? Even-odd rule over all rings, so courtyards count as outside.
export function insideRings(x, y, rings) {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}

function pointSegDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const ex = ax + t * dx - px
  const ey = ay + t * dy - py
  return ex * ex + ey * ey
}

function cross(ax, ay, bx, by, cx, cy) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
}

// Squared shortest distance between segment p–q and segment s–t (0 if they cross).
export function segSegDist2(px, py, qx, qy, sx, sy, tx, ty) {
  const d1 = cross(px, py, qx, qy, sx, sy)
  const d2 = cross(px, py, qx, qy, tx, ty)
  const d3 = cross(sx, sy, tx, ty, px, py)
  const d4 = cross(sx, sy, tx, ty, qx, qy)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0
  return Math.min(
    pointSegDist2(px, py, sx, sy, tx, ty),
    pointSegDist2(qx, qy, sx, sy, tx, ty),
    pointSegDist2(sx, sy, px, py, qx, qy),
    pointSegDist2(tx, ty, px, py, qx, qy),
  )
}

// Cut a ring down to the part inside a convex polygon (Sutherland–Hodgman).
// The ring may be any shape; the signed area of the result is exactly the signed
// area of the ring that lies inside the convex polygon, which is all we need it for.
export function clipRingToConvex(ring, convex) {
  const ccw = signedArea(convex) > 0
  let out = ring
  for (let i = 0; i < convex.length && out.length; i++) {
    const [ax, ay] = convex[i]
    const [bx, by] = convex[(i + 1) % convex.length]
    const side = (x, y) => (ccw ? 1 : -1) * cross(ax, ay, bx, by, x, y)
    const input = out
    out = []
    for (let k = 0; k < input.length; k++) {
      const cur = input[k]
      const prev = input[(k + input.length - 1) % input.length]
      const sc = side(cur[0], cur[1])
      const sp = side(prev[0], prev[1])
      if (sc >= 0) {
        if (sp < 0) out.push(intersect(prev, cur, sp, sc))
        out.push(cur)
      } else if (sp >= 0) {
        out.push(intersect(prev, cur, sp, sc))
      }
    }
  }
  return out
}

function intersect(p, q, sp, sq) {
  const t = sp / (sp - sq)
  return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]
}
